import { getRecipes, saveRecipeRows, getRecipeById, ensureRecipesLoaded, recipesLoaded } from "./storage/recipes"
import { linesProductionCost, repriceRecipeLines } from "@/lib/recipe-lines"
import { scaleBaseYield } from "@/lib/yield-units"
import { getIngredients, saveIngredientRows, getIngredientByRecipeId, ensureIngredientsLoaded, ingredientsLoaded } from "./storage/ingredients"
import { linkedIngredientFromRecipe } from "./subrecipe/core"
import { getAccountStorageScope, getFromStorage, saveToStorage, STORAGE_KEYS } from "./storage/core"
import { SUBRECIPE_CLASSIFICATION, type Recipe } from "@/types/recipe"
import type { Ingredient } from "@/types/ingredient"
import { applyPriceRule, type PricingContext } from "./recipe-pricing"
import { getBusinessById, getEffectivePricingDefaults } from "./storage/businesses"
import { calculateTotalMonthlyExpenses, fixedCostPerPlateOf } from "@/types/business"
import { getCurrentCurrencyCode } from "./currency"
import { costCascadeOrder } from "./cost-cascade-order"
import { getSupabaseBrowserClient } from "@/lib/supabase/client"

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

// Serialize mutations for the same account/space in this browser. Server-side concurrent
// device edits still need a transactional/versioned mutation (not implied by this queue).
const running = new Map<string, Promise<unknown>>()
async function withCostLock<T>(businessId: string, work: (assertSession: () => Promise<void>, userId: string) => Promise<T>): Promise<T> {
  const supabase = getSupabaseBrowserClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error("no-session")
  const assertSession = async () => {
    const current = await supabase.auth.getUser()
    if (current.data.user?.id !== user.id) throw new Error("session-changed")
  }
  const key = `${user.id}:${businessId}`
  const previous = running.get(key) ?? Promise.resolve()
  const task = previous.catch(() => undefined).then(async () => {
    await assertSession()
    await Promise.all([ensureIngredientsLoaded(businessId), ensureRecipesLoaded(businessId)])
    await assertSession()
    if (!ingredientsLoaded(businessId) || !recipesLoaded(businessId)) throw new Error("cost-catalog-not-loaded")
    return work(assertSession, user.id)
  })
  running.set(key, task)
  try { return await task } finally { if (running.get(key) === task) running.delete(key) }
}

function copyRecipes(businessId: string): Recipe[] {
  return JSON.parse(JSON.stringify(getRecipes(businessId)))
}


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
  preview = false,
  forcedRecipes: readonly string[] = [],
): { linked: Ingredient[]; affectedFor: (id: string) => Set<string> } {
  const pricingCtx = pricingContextFor(businessId)
  const before = new Map<string, { cost: number; unitCost: number }>()
  const changedLinked = new Map<string, Ingredient>()
  const graph = costCascadeOrder(recipes, ingredientsById, startIngredientIds, isSubRecipeRecipe, forcedRecipes)
  const activeChanges = new Set(startIngredientIds)

  // Detect cycles before changing anything. With a DAG, each recipe is priced once, after
  // all affected linked ingredients feeding it have their final unit costs.
  for (const recipe of graph.order) {
    if (!forcedRecipes.length && !recipe.ingredients?.some(line => line.ingredientId && activeChanges.has(line.ingredientId))) continue
    const cost = recipe.totalCost || 0
    before.set(recipe.id, { cost, unitCost: recipe.costPerServing ?? cost / scaleBaseYield(recipe) })
    recipe.ingredients = repriceRecipeLines(recipe.ingredients ?? [], ingredientsById)
    recipe.totalCost = linesProductionCost(recipe.ingredients)
    recipe.costPerServing = recipe.totalCost / scaleBaseYield(recipe)
    if (isSubRecipeRecipe(recipe)) {
      const links = graph.linkedByRecipe.get(recipe.id) ?? []
      for (const existing of links.length ? links : preview ? [] : [null]) {
        const linked = linkedIngredientFromRecipe(recipe, existing, businessId)
        const previous = ingredientsById.get(linked.id)
        ingredientsById.set(linked.id, linked)
        changedLinked.set(linked.id, linked)
        if (!previous || Math.abs((previous.pricing?.pricePerUnit || 0) - (linked.pricing?.pricePerUnit || 0)) > 1e-9) activeChanges.add(linked.id)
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

    const linked = [...changedLinked.values()].find(i => i.recipeId === recipe.id)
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
  return { linked: [...changedLinked.values()], affectedFor: graph.affectedFor }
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

function dispatchRecalculated(result: RecalculationResult, expectedUserId: string): void {
  if (typeof window !== "undefined" && getAccountStorageScope() === expectedUserId) {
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
  return updateIngredientPricesAndRecalculate(businessId, [{ id: ingredientId, price: newPrice }])
}

/** One cascade and confirmed targeted batch for a supplier's changed prices. */
export async function updateIngredientPricesAndRecalculate(
  businessId: string,
  changes: { id: string; price: number; replacement?: Ingredient }[],
  expectedUserId?: string,
): Promise<RecalculationResult> {
  return withCostLock(businessId, async (assertSession, userId) => {
    if (expectedUserId !== undefined && expectedUserId !== userId) throw new Error("session-changed")
    const requested = new Map(changes.map(c => [c.id, c]))
    const ingredientsById = new Map(getIngredients(businessId).map(i => [i.id, i]))
    const records: { before: Ingredient; after: Ingredient }[] = []
    for (const [id, change] of requested) {
      const { price, replacement } = change
      const ingredient = ingredientsById.get(id)
      if (!ingredient) throw new Error(`Ingredient not found: ${id}`)
      if (!Number.isFinite(price) || price < 0) throw new Error("invalid-price")
      const now = new Date().toISOString()
      const after: Ingredient = {
        ...ingredient,
        ...replacement,
        id,
        pricing: { ...(replacement?.pricing ?? ingredient.pricing), purchasePrice: price, pricePerUnit: replacement?.pricing.pricePerUnit ?? price / (ingredient.pricing?.netContent || 1), lastUpdated: now },
        metadata: { ...ingredient.metadata, ...replacement?.metadata, updatedAt: now, version: (ingredient.metadata?.version || 1) + 1 },
      }
      ingredientsById.set(id, after)
      records.push({ before: ingredient, after })
    }
    const first = records[0]
    const result = emptyResult(first?.before.id ?? "", first?.before.name ?? "", first?.before.pricing?.purchasePrice ?? 0, first?.after.pricing.purchasePrice ?? 0)
    if (!records.length) return result
    const recipes = copyRecipes(businessId)
    const cascade = runCostCascade(businessId, recipes, ingredientsById, [...requested.keys()], result)
    const ingredientWrites = new Map(records.map(({ after }) => [after.id, after]))
    for (const linked of cascade.linked) ingredientWrites.set(linked.id, linked)
    const ids = new Set(result.affectedRecipes.map(r => r.recipeId))
    await assertSession()
    await saveIngredientRows([...ingredientWrites.values()], businessId, userId)
    await assertSession()
    await saveRecipeRows(recipes.filter(r => ids.has(r.id)), businessId, userId)
    await assertSession()
    // History is appended only after both writes confirm. No false successful result.
    const notifications = getFromStorage<PriceChangeNotification[]>(STORAGE_KEYS.NOTIFICATIONS, businessId, userId) || []
    for (const { before, after } of records) {
      const affected = cascade.affectedFor(before.id)
      const names = result.affectedRecipes.filter(r => affected.has(r.recipeId)).map(r => r.recipeName)
      notifications.push({
        id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`,
        businessId, ingredientId: before.id, ingredientName: before.name,
        oldPrice: before.pricing?.purchasePrice || 0, newPrice: after.pricing.purchasePrice,
        affectedRecipesCount: names.length, affectedRecipes: names, timestamp: result.timestamp, read: false,
      })
    }
    saveToStorage(STORAGE_KEYS.NOTIFICATIONS, notifications, businessId, userId)
    dispatchRecalculated(result, userId)
    return result
  })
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
  return withCostLock(businessId, async (assertSession, userId) => {
    const linked = getIngredientByRecipeId(subRecipeId, businessId)
    const subRecipe = getRecipeById(subRecipeId, businessId)
    if (!linked || !subRecipe) return null
    const recipes = copyRecipes(businessId)
    if (!recipes.some(r => r.ingredients?.some(item => item.ingredientId === linked.id))) return null
    const ingredientsById = new Map(getIngredients(businessId).map(i => [i.id, i]))
    const unit = linked.pricing?.pricePerUnit || 0
    const result = emptyResult(linked.id, subRecipe.name, unit, unit)
    const cascade = runCostCascade(businessId, recipes, ingredientsById, [linked.id], result)
    const ids = new Set(result.affectedRecipes.map(r => r.recipeId))
    await assertSession()
    await saveIngredientRows(cascade.linked, businessId, userId)
    await assertSession()
    await saveRecipeRows(recipes.filter(r => ids.has(r.id)), businessId, userId)
    await assertSession()
    dispatchRecalculated(result, userId)
    return result
  })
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
  runCostCascade(businessId, recipes, ingredientsById, startIds, result, true)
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
  return withCostLock(businessId, async (assertSession, userId) => {
    const result = emptyResult("", "", 0, 0)
    const startIds = changedCostIds(previousIngredients, nextIngredients)
    if (!startIds.length) return result
    const recipes = copyRecipes(businessId)
    const ingredientsById = new Map(getIngredients(businessId).map(i => [i.id, i]))
    // Caller has already confirmed the changed ingredients; only overlay the actual changes,
    // not unrelated entries from a stale spreadsheet snapshot.
    const changed = new Set(startIds)
    for (const ing of nextIngredients) if (changed.has(ing.id)) ingredientsById.set(ing.id, ing)
    const cascade = runCostCascade(businessId, recipes, ingredientsById, startIds, result)
    const ids = new Set(result.affectedRecipes.map(r => r.recipeId))
    await assertSession()
    await saveIngredientRows(cascade.linked, businessId, userId)
    await assertSession()
    await saveRecipeRows(recipes.filter(r => ids.has(r.id)), businessId, userId)
    await assertSession()
    dispatchRecalculated(result, userId)
    return result
  })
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
  const recipes = copyRecipes(businessId)
  const changes: RecipePriceChange[] = []
  const touched = new Set<string>()
  for (const item of items) {
    const recipe = recipes.find((r) => r.id === item.recipeId)
    if (!recipe) continue
    const accepted = acceptedIds.includes(item.recipeId)
    if (accepted) {
      Object.assign(recipe, subRecipePricePatch(recipe, item.suggestedPrice))
      changes.push({ kind: "raised", recipeId: recipe.id, recipeName: recipe.name, oldPrice: item.currentPrice, newPrice: item.suggestedPrice })
      touched.add(recipe.id)
    }
    if (remember) {
      recipe.subRecipePriceUpdate = accepted ? "always" : "never"
      touched.add(recipe.id)
    }
  }
  if (touched.size) await saveRecipeRows(recipes.filter(r => touched.has(r.id)), businessId)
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

/** Uses the existing audited cost cascade for a selected set of changed recipe lines.
 * This only constructs a plan; the caller must persist it atomically. */
export function planReplacementCascade(businessId: string, recipes: Recipe[], ingredients: Ingredient[], forcedRecipes: string[]) {
  const result = emptyResult("", "", 0, 0)
  const map = new Map(ingredients.map(i => [i.id, i]))
  const cascade = runCostCascade(businessId, recipes, map, [], result, true, forcedRecipes)
  const changed = new Set(result.affectedRecipes.map(r => r.recipeId))
  return { recipes: recipes.filter(r => changed.has(r.id)), linked: cascade.linked, result }
}
