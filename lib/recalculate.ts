import { getRecipes, saveRecipes, getRecipeById } from "./storage/recipes"
import { repriceRecipeLines } from "@/lib/recipe-lines"
import { getIngredients, updateIngredient, getIngredientByRecipeId } from "./storage/ingredients"
import { syncSubRecipeToIngredient } from "./subrecipe/core"
import { getFromStorage, saveToStorage, STORAGE_KEYS } from "./storage/core"
import { SUBRECIPE_CLASSIFICATION, type Recipe } from "@/types/recipe"
import type { Ingredient } from "@/types/ingredient"
import { applyPriceRule, type PricingContext } from "./recipe-pricing"
import { getBusinessById, getEffectivePricingDefaults } from "./storage/businesses"
import { calculateTotalMonthlyExpenses, fixedCostPerPlateOf } from "@/types/business"
import { getCurrentCurrencyCode } from "./currency"

/** Cambio de precio de venta de una receta por la regla de docs/162. */
export type RecipePriceChange =
  | { kind: "raised"; recipeId: string; recipeName: string; oldPrice: number; newPrice: number }
  | { kind: "kept"; recipeId: string; recipeName: string; price: number; oldMargin: number; newMargin: number }

export interface RecalculationResult {
  ingredientId: string
  ingredientName: string
  oldPrice: number
  newPrice: number
  affectedRecipes: {
    recipeId: string
    recipeName: string
    oldCost: number
    newCost: number
    costDifference: number
    percentChange: number
  }[]
  affectedSubRecipes: {
    recipeId: string
    recipeName: string
    linkedIngredientId: string
    oldUnitCost: number
    newUnitCost: number
  }[]
  /** Precios de venta que subieron, o que se mantuvieron con más margen (docs/162). */
  priceChanges: RecipePriceChange[]
  /**
   * Subrecetas con precio de venta escrito a mano cuyo precio sugerido quedó por encima
   * del actual y que están en «Preguntarme» (docs/164): la pantalla pregunta si se sube.
   */
  pendingSubRecipePrices: PendingSubRecipePrice[]
  timestamp: string
}

/** Subreceta a la que se le puede subir el precio de venta, si la persona lo acepta (docs/164). */
export interface PendingSubRecipePrice {
  recipeId: string
  recipeName: string
  currentPrice: number
  suggestedPrice: number
}

/** Qué hacer con el precio de venta escrito a mano de una subreceta cuando cambia su costo. */
export type SubRecipePriceMode = "ask" | "always" | "never"

export function subRecipePriceModeOf(recipe: Pick<Recipe, "subRecipePriceUpdate">): SubRecipePriceMode {
  return recipe.subRecipePriceUpdate === "always" || recipe.subRecipePriceUpdate === "never"
    ? recipe.subRecipePriceUpdate
    : "ask"
}

export interface PriceChangeNotification {
  id: string
  businessId: string
  ingredientId: string
  ingredientName: string
  oldPrice: number
  newPrice: number
  affectedRecipesCount: number
  affectedRecipes: string[] // Recipe names
  timestamp: string
  read: boolean
}


function isSubRecipeRecipe(recipe: Recipe): boolean {
  return recipe.classification === SUBRECIPE_CLASSIFICATION || recipe.isSubRecipe === true
}

export function pricingContextFor(businessId: string): PricingContext {
  // Contexto del precio sugerido, igual que en la Ficha Técnica (moneda, costo fijo por
  // plato del negocio y objetivo de food cost por defecto).
  const business = getBusinessById(businessId)
  return {
    currencyCode: getCurrentCurrencyCode(),
    fixedCostPerPlate: fixedCostPerPlateOf(business),
    defaultTargetFoodCostPercent: getEffectivePricingDefaults(businessId).targetFoodCostPercent,
  }
}

const MAX_CASCADE_STEPS = 500

/**
 * Cascada completa de costos (docs/164). Parte de ingredientes cuyo precio por unidad ya
 * cambió (en `ingredientsById`) y recalcula todas las recetas que los usan; cuando una de
 * ellas es una subreceta, actualiza su ingrediente vinculado y sigue con las recetas que
 * usan ESA subreceta, en cualquier nivel. Antes (docs/162) se paraba en el primer nivel:
 * los platos que llevaban la salsa, y no el tomate suelto, quedaban con el costo viejo.
 *
 * Al final aplica la regla de precio una sola vez por receta, con su costo unitario de
 * ANTES de la cascada y el de después:
 * - Platos (no subrecetas): «el precio solo sube» (docs/162), sin preguntar.
 * - Subrecetas con precio de venta escrito a mano (customUnitPrice) cuyo sugerido nuevo
 *   supera ese precio: según `subRecipePriceUpdate` — "always" lo sube, "never" lo deja,
 *   "ask" (por defecto) lo devuelve en pendingSubRecipePrices para que la pantalla
 *   pregunte. Una baja de costo en una subreceta no cambia nada (el precio ya es fijo).
 */
function runCostCascade(
  businessId: string,
  recipes: Recipe[],
  ingredientsById: Map<string, Ingredient>,
  startIngredientIds: string[],
  result: RecalculationResult,
  // Cómo se actualiza el ingrediente vinculado de una subreceta. Por defecto se guarda
  // (syncSubRecipeToIngredient); la vista previa (docs/228) lo calcula sin guardar.
  syncLinked: (recipe: Recipe) => Ingredient | null = (recipe) => syncSubRecipeToIngredient(recipe, businessId),
): void {
  const pricingCtx = pricingContextFor(businessId)
  const before = new Map<string, { cost: number; unitCost: number }>()
  const worklist = [...startIngredientIds]
  let steps = 0

  while (worklist.length > 0 && steps < MAX_CASCADE_STEPS) {
    steps++
    const changedId = worklist.shift() as string
    for (const recipe of recipes) {
      if (!recipe.ingredients?.some((item) => item.ingredientId === changedId)) continue

      if (!before.has(recipe.id)) {
        const cost = recipe.totalCost || 0
        before.set(recipe.id, {
          cost,
          unitCost: recipe.costPerServing ?? (recipe.yieldAmount > 0 ? cost / recipe.yieldAmount : cost),
        })
      }

      // BUG CORREGIDO (sesiones anteriores): el costo es Σ cantidad × precio por unidad
      // (purchasePrice ÷ contenido neto), nunca × el precio del paquete completo.
      let newCost = 0
      for (const item of recipe.ingredients ?? []) {
        const ing = item.ingredientId ? ingredientsById.get(item.ingredientId) : undefined
        if (ing) newCost += item.quantity * (ing.pricing?.pricePerUnit || 0)
      }
      // Las líneas también (docs/384): la Ficha y el PDF suman su extensión. Antes solo se
      // cambiaba el total y la Ficha seguía mostrando el costo y el precio viejos.
      recipe.ingredients = repriceRecipeLines(recipe.ingredients ?? [], ingredientsById)
      recipe.totalCost = newCost
      recipe.costPerServing = recipe.yieldAmount > 0 ? newCost / recipe.yieldAmount : newCost

      if (isSubRecipeRecipe(recipe)) {
        const linked = syncLinked(recipe)
        if (linked) {
          const previous = ingredientsById.get(linked.id)
          ingredientsById.set(linked.id, linked)
          const changed =
            !previous || Math.abs((previous.pricing?.pricePerUnit || 0) - (linked.pricing?.pricePerUnit || 0)) > 1e-9
          if (changed && !worklist.includes(linked.id)) worklist.push(linked.id)
        }
      }
    }
  }

  for (const recipe of recipes) {
    const old = before.get(recipe.id)
    if (!old) continue
    const newCost = recipe.totalCost || 0
    result.affectedRecipes.push({
      recipeId: recipe.id,
      recipeName: recipe.name,
      oldCost: old.cost,
      newCost,
      costDifference: newCost - old.cost,
      percentChange: old.cost > 0 ? ((newCost - old.cost) / old.cost) * 100 : 0,
    })

    if (!isSubRecipeRecipe(recipe)) {
      const outcome = applyPriceRule(recipe, old.unitCost, recipe.costPerServing, pricingCtx)
      if (outcome.kind === "raised") {
        Object.assign(recipe, outcome.patch)
        result.priceChanges.push({ kind: "raised", recipeId: recipe.id, recipeName: recipe.name, oldPrice: outcome.oldPrice, newPrice: outcome.newPrice })
      } else if (outcome.kind === "kept") {
        Object.assign(recipe, outcome.patch)
        result.priceChanges.push({ kind: "kept", recipeId: recipe.id, recipeName: recipe.name, price: outcome.price, oldMargin: outcome.oldMargin, newMargin: outcome.newMargin })
      }
      continue
    }

    const linked = getIngredientByRecipeId(recipe.id, businessId)
    if (linked) {
      result.affectedSubRecipes.push({
        recipeId: recipe.id,
        recipeName: recipe.name,
        linkedIngredientId: linked.id,
        oldUnitCost: old.unitCost,
        newUnitCost: recipe.costPerServing,
      })
    }

    // Subreceta: solo cuenta si tiene un precio de venta escrito a mano.
    if (!((recipe.customUnitPrice ?? 0) > 0)) continue
    const outcome = applyPriceRule(recipe, old.unitCost, recipe.costPerServing, pricingCtx)
    if (outcome.kind !== "raised") continue
    const mode = subRecipePriceModeOf(recipe)
    if (mode === "never") continue
    if (mode === "always") {
      Object.assign(recipe, subRecipePricePatch(recipe, outcome.newPrice))
      result.priceChanges.push({ kind: "raised", recipeId: recipe.id, recipeName: recipe.name, oldPrice: outcome.oldPrice, newPrice: outcome.newPrice })
    } else {
      result.pendingSubRecipePrices.push({
        recipeId: recipe.id,
        recipeName: recipe.name,
        currentPrice: outcome.oldPrice,
        suggestedPrice: outcome.newPrice,
      })
    }
  }
}

/**
 * Al subirle el precio a una subreceta se mantiene como precio escrito a mano, para que
 * siga contando como «subreceta con precio de venta» la próxima vez.
 */
function subRecipePricePatch(recipe: Recipe, price: number): Partial<Recipe> {
  const yieldAmount = recipe.yieldAmount > 0 ? recipe.yieldAmount : 1
  return { unitPrice: price, customUnitPrice: price, totalPrice: price * yieldAmount }
}

function emptyResult(id: string, name: string, oldPrice: number, newPrice: number): RecalculationResult {
  return {
    ingredientId: id,
    ingredientName: name,
    oldPrice,
    newPrice,
    affectedRecipes: [],
    affectedSubRecipes: [],
    priceChanges: [],
    pendingSubRecipePrices: [],
    timestamp: new Date().toISOString(),
  }
}

function dispatchRecalculated(result: RecalculationResult): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("priceRecalculated", { detail: result }))
  }
}

/**
 * Update ingredient price and recalculate all affected recipes
 * This is the CORE FUNCTION for price changes
 */
export async function updateIngredientPriceAndRecalculate(
  businessId: string,
  ingredientId: string,
  newPrice: number,
): Promise<RecalculationResult> {
  const ingredients = getIngredients(businessId)
  const recipes = getRecipes(businessId)

  const ingredient = ingredients.find((i) => i.id === ingredientId)
  if (!ingredient) {
    throw new Error(`Ingredient not found: ${ingredientId}`)
  }

  const oldPrice = ingredient.pricing?.purchasePrice || 0
  const netContent = ingredient.pricing?.netContent || 1

  // BUG CORREGIDO: pricePerUnit se guardaba igual a newPrice (el precio del paquete
  // completo), en vez de newPrice ÷ contenido neto.
  const newPricing = {
    ...ingredient.pricing,
    purchasePrice: newPrice,
    pricePerUnit: newPrice / netContent,
    lastUpdated: new Date().toISOString(),
  }
  updateIngredient(ingredientId, { pricing: newPricing }, businessId)

  const ingredientsById = new Map(ingredients.map((i) => [i.id, i]))
  ingredientsById.set(ingredientId, { ...ingredient, pricing: newPricing })

  const result = emptyResult(ingredient.id, ingredient.name, oldPrice, newPrice)
  runCostCascade(businessId, recipes, ingredientsById, [ingredientId], result)
  saveRecipes(recipes, businessId)

  // Bitácora de precios del ingrediente (historial y tendencia de 90 días).
  const notification: PriceChangeNotification = {
    id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    businessId,
    ingredientId: ingredient.id,
    ingredientName: ingredient.name,
    oldPrice,
    newPrice,
    affectedRecipesCount: result.affectedRecipes.length,
    affectedRecipes: result.affectedRecipes.map((r) => r.recipeName),
    timestamp: new Date().toISOString(),
    read: false,
  }
  const notifications = getFromStorage<PriceChangeNotification[]>(STORAGE_KEYS.NOTIFICATIONS, businessId) || []
  notifications.push(notification)
  saveToStorage(STORAGE_KEYS.NOTIFICATIONS, notifications, businessId)

  dispatchRecalculated(result)
  return result
}

/**
 * Después de guardar una subreceta en la Ficha Técnica (docs/164): recalcula los platos
 * y subrecetas que la usan, en cualquier nivel, con la misma regla de precio. Antes se
 * quedaban con el costo viejo hasta abrirlos y guardarlos a mano. La subreceta ya debe
 * estar guardada y sincronizada como ingrediente (syncSubRecipeToIngredient).
 */
export async function recalculateDependentsOfSubRecipe(
  businessId: string,
  subRecipeId: string,
): Promise<RecalculationResult | null> {
  const linked = getIngredientByRecipeId(subRecipeId, businessId)
  const subRecipe = getRecipeById(subRecipeId, businessId)
  if (!linked || !subRecipe) return null
  const recipes = getRecipes(businessId)
  const usedSomewhere = recipes.some(
    (r) => r.id !== subRecipeId && r.ingredients?.some((item) => item.ingredientId === linked.id),
  )
  if (!usedSomewhere) return null

  const ingredientsById = new Map(getIngredients(businessId).map((i) => [i.id, i]))
  ingredientsById.set(linked.id, linked)
  const unit = linked.pricing?.pricePerUnit || 0
  const result = emptyResult(linked.id, subRecipe.name, unit, unit)
  runCostCascade(businessId, recipes, ingredientsById, [linked.id], result)
  saveRecipes(recipes, businessId)
  dispatchRecalculated(result)
  return result
}

/**
 * Ingredientes cuyo costo por unidad cambia entre la lista guardada y `next` (p. ej. al
 * encender o apagar la merma, docs/228).
 */
function changedCostIds(current: Ingredient[], next: Ingredient[]): string[] {
  const before = new Map(current.map((i) => [i.id, i.pricing?.pricePerUnit || 0]))
  return next
    .filter((i) => Math.abs((before.get(i.id) ?? 0) - (i.pricing?.pricePerUnit || 0)) > 1e-9)
    .map((i) => i.id)
}

/**
 * Vista previa, SIN guardar nada: qué recetas cambiarían de costo (y de precio, con la
 * regla de docs/162) si los ingredientes pasaran a `nextIngredients`. La usa la ventana
 * de merma para avisar antes de guardar qué fichas se van a recalcular (docs/228).
 */
export function previewIngredientCostChanges(businessId: string, nextIngredients: Ingredient[]): RecalculationResult {
  const result = emptyResult("", "", 0, 0)
  const startIds = changedCostIds(getIngredients(businessId), nextIngredients)
  if (startIds.length === 0) return result
  const recipes: Recipe[] = JSON.parse(JSON.stringify(getRecipes(businessId)))
  const ingredientsById = new Map(getIngredients(businessId).map((i) => [i.id, i]))
  for (const ing of nextIngredients) ingredientsById.set(ing.id, ing)
  // Subreceta: su ingrediente vinculado toma el nuevo costo unitario, solo en memoria.
  const previewLinked = (recipe: Recipe): Ingredient | null => {
    const linked = [...ingredientsById.values()].find((i) => i.recipeId === recipe.id)
    if (!linked) return null
    const unitCost = recipe.yieldAmount > 0 ? recipe.totalCost / recipe.yieldAmount : recipe.totalCost
    return { ...linked, pricing: { ...linked.pricing, purchasePrice: unitCost, pricePerUnit: unitCost } }
  }
  runCostCascade(businessId, recipes, ingredientsById, startIds, result, previewLinked)
  result.affectedRecipes = result.affectedRecipes.filter((r) => Math.abs(r.costDifference) > 0.005)
  return result
}

/**
 * Recalcula en cascada las recetas después de guardar ingredientes cuyo costo por unidad
 * cambió sin tocar su precio de compra (merma encendida o apagada, docs/228). Antes, la
 * merma solo cambiaba los ingredientes: las fichas quedaban con el costo viejo.
 * `previousIngredients` = la lista ANTES de guardar.
 */
export async function recalculateAfterIngredientChanges(
  businessId: string,
  previousIngredients: Ingredient[],
  nextIngredients: Ingredient[],
): Promise<RecalculationResult> {
  const result = emptyResult("", "", 0, 0)
  const startIds = changedCostIds(previousIngredients, nextIngredients)
  if (startIds.length === 0) return result
  const recipes = getRecipes(businessId)
  const ingredientsById = new Map(getIngredients(businessId).map((i) => [i.id, i]))
  for (const ing of nextIngredients) ingredientsById.set(ing.id, ing)
  runCostCascade(businessId, recipes, ingredientsById, startIds, result)
  await saveRecipes(recipes, businessId)
  dispatchRecalculated(result)
  return result
}

/**
 * Respuesta de la persona a la pregunta de docs/164: a las subrecetas aceptadas se les
 * sube el precio de venta al sugerido (como precio escrito a mano). Con `remember`, cada
 * subreceta guarda su elección ("always" para las aceptadas, "never" para las demás),
 * que se cambia después en su Ficha Técnica. Devuelve los cambios para Notificaciones.
 */
export async function applySubRecipePriceDecisions(
  businessId: string,
  items: PendingSubRecipePrice[],
  acceptedIds: string[],
  remember: boolean,
): Promise<RecipePriceChange[]> {
  const recipes = getRecipes(businessId)
  const changes: RecipePriceChange[] = []
  let touched = false
  for (const item of items) {
    const recipe = recipes.find((r) => r.id === item.recipeId)
    if (!recipe) continue
    const accepted = acceptedIds.includes(item.recipeId)
    if (accepted) {
      Object.assign(recipe, subRecipePricePatch(recipe, item.suggestedPrice))
      changes.push({ kind: "raised", recipeId: recipe.id, recipeName: recipe.name, oldPrice: item.currentPrice, newPrice: item.suggestedPrice })
      touched = true
    }
    if (remember) {
      recipe.subRecipePriceUpdate = accepted ? "always" : "never"
      touched = true
    }
  }
  if (touched) await saveRecipes(recipes, businessId)
  return changes
}

/**
 * Avisa a la ventana global (components/subrecipe-price-prompt.tsx) que hay subrecetas
 * por preguntar. `raisedDishes` = platos que ya subieron solos, para el texto.
 */
export const SUBRECIPE_PRICE_PROMPT_EVENT = "subRecipePricePrompt"

export interface SubRecipePricePromptDetail {
  businessId: string
  items: PendingSubRecipePrice[]
  raisedDishes: number
  sourceName?: string
}

export function requestSubRecipePricePrompt(
  businessId: string,
  results: (RecalculationResult | null | undefined)[],
  sourceName?: string,
): void {
  if (typeof window === "undefined") return
  const items: PendingSubRecipePrice[] = []
  let raisedDishes = 0
  for (const r of results) {
    if (!r) continue
    raisedDishes += r.priceChanges.filter((c) => c.kind === "raised").length
    for (const p of r.pendingSubRecipePrices) if (!items.some((i) => i.recipeId === p.recipeId)) items.push(p)
  }
  if (items.length === 0) return
  const detail: SubRecipePricePromptDetail = { businessId, items, raisedDishes, sourceName }
  window.dispatchEvent(new CustomEvent(SUBRECIPE_PRICE_PROMPT_EVENT, { detail }))
}

/**
 * Get unread notifications
 */
export function getUnreadNotifications(businessId: string): PriceChangeNotification[] {
  const notifications = getFromStorage<PriceChangeNotification[]>(STORAGE_KEYS.NOTIFICATIONS, businessId) || []
  return notifications.filter((n) => !n.read)
}

/**
 * Historial completo de cambios de precio (leídos o no) — a diferencia de
 * getUnreadNotifications, no filtra por `read`, porque aquí se usa como bitácora de
 * precios en el tiempo, no como bandeja de notificaciones pendientes. Cada entrada ya
 * viene con ingredientId estable, precio anterior/nuevo, y timestamp — no hace falta
 * una tabla nueva de historial (ver docs/35).
 */
export function getPriceChangeHistory(businessId: string, ingredientId?: string): PriceChangeNotification[] {
  const notifications = getFromStorage<PriceChangeNotification[]>(STORAGE_KEYS.NOTIFICATIONS, businessId) || []
  const filtered = ingredientId ? notifications.filter((n) => n.ingredientId === ingredientId) : notifications
  return [...filtered].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
}

/**
 * Mark notification as read
 */
export function markNotificationAsRead(businessId: string, notificationId: string): void {
  const notifications = getFromStorage<PriceChangeNotification[]>(STORAGE_KEYS.NOTIFICATIONS, businessId) || []

  const notification = notifications.find((n) => n.id === notificationId)
  if (notification) {
    notification.read = true
    saveToStorage(STORAGE_KEYS.NOTIFICATIONS, notifications, businessId)
  }
}
