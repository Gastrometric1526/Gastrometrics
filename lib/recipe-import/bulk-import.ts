/**
 * Traer varias recetas de un documento de una vez (pedido del dueño, docs/415).
 *
 * Una receta sola sigue el camino de siempre: se revisa y se abre en la Ficha Técnica.
 * Varias se guardan directo en Mis Recetas, cada una con su costo y su precio sugerido:
 * - cada ingrediente se empareja con la base con el mismo `findBestMatch` del diálogo;
 * - un ingrediente que no está en la base se crea UNA sola vez, aunque salga en varias
 *   recetas (la sal del pan y la de la salsa son el mismo ingrediente nuevo);
 * - el costo sale de las mismas filas que arma la Ficha (`buildImportedRows`) y el precio
 *   de `suggestedUnitPrice`, con el método y los porcentajes por defecto del negocio.
 *
 * Lo puro (`planBulkImport`, `buildImportedRecipe`) está probado en bulk-import.test.ts;
 * `saveBulkImport` solo crea y guarda con el almacenamiento de siempre.
 */

import type { Category, Ingredient, Unit } from "@/types/ingredient"
import type { Recipe, RecipeImportOrigin } from "@/types/recipe"
import type { PricingMethod } from "@/types/business"
import type { PricingPercentages } from "@/lib/pricing-percentages"
import { suggestedUnitPrice, type PricingContext } from "@/lib/recipe-pricing"
import type { ParsedIngredient, ParsedRecipe } from "./parse-recipe"
import { convertToUnit, defaultUnitFor, findBestMatch } from "./match-ingredients"
import { guessCategory } from "./guess-category"
import { buildImportedRows, type PendingImportIngredient, type PendingRecipeImport } from "./pending-import"

/** Clasificación con que entran las recetas traídas juntas (se cambia en su Ficha). */
export const BULK_IMPORT_CLASSIFICATION = "Línea caliente (Cuisine chaude)"

/**
 * Precio escrito en la ficha ("Harina 0.500 Kg $11.00") → precio por la unidad de compra
 * del ingrediente nuevo (docs/151). Vacío si la ficha no traía costo.
 */
export function priceFromSheet(p: Pick<ParsedIngredient, "unitCost" | "baseAmount" | "quantity">, unit: Unit): string {
  if (!p.unitCost || !p.baseAmount || !(p.quantity > 0)) return ""
  const perBase = p.unitCost / (p.baseAmount / p.quantity) // por g, ml o unidad
  const unitBase = unit === "kilogramos" || unit === "litros" ? 1000 : 1
  const price = Math.round(perBase * unitBase * 100) / 100
  return price > 0 ? String(price) : ""
}

export interface NewIngredientPlan {
  /** Id provisional ("new:0") con que lo usan las recetas del plan. */
  tempId: string
  name: string
  unit: Unit
  category: Category
  price: number
}

export interface BulkRecipePlan {
  pending: PendingRecipeImport
  /** Líneas cuya cantidad no se pudo pasar a la unidad del ingrediente (quedó la escrita). */
  toReview: number
}

export interface BulkImportPlan {
  recipes: BulkRecipePlan[]
  newIngredients: NewIngredientPlan[]
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/**
 * Empareja los ingredientes de varias recetas leídas con la base y decide cuáles crear.
 * Las líneas sin cantidad («sal al gusto») no entran: la Ficha tampoco las guarda.
 */
export function planBulkImport(
  parsed: ParsedRecipe[],
  base: Ingredient[],
  language: string,
  origin?: RecipeImportOrigin,
): BulkImportPlan {
  const newIngredients: NewIngredientPlan[] = []
  // Los nuevos también se buscan, para que la segunda receta use el que creó la primera.
  const planned: Ingredient[] = []
  const recipes = parsed.map((recipe): BulkRecipePlan => {
    let toReview = 0
    const ingredients: PendingImportIngredient[] = []
    for (const p of recipe.ingredients) {
      if (!p.name.trim() || !(p.quantity > 0)) continue
      const match = findBestMatch(p.name, [...base, ...planned], language)
      let id: string
      let unit: Unit
      if (match) {
        id = match.id
        unit = match.unit
      } else {
        unit = defaultUnitFor(p.dimension)
        id = `new:${newIngredients.length}`
        const plan: NewIngredientPlan = {
          tempId: id,
          name: capitalize(p.name.trim()),
          unit,
          category: guessCategory(p.name),
          price: Math.max(0, Number(priceFromSheet(p, unit)) || 0),
        }
        newIngredients.push(plan)
        planned.push(asIngredient(plan))
      }
      const converted = convertToUnit(p, unit)
      if (converted === null) toReview++
      ingredients.push({ ingredientId: id, quantity: converted ?? p.quantity, note: [p.section, p.note].filter(Boolean).join(" · ") })
    }
    const servings = Math.max(1, recipe.servings ?? 1)
    return {
      toReview,
      pending: {
        name: recipe.name.trim(),
        servings,
        yieldAmount: recipe.yieldAmount ?? servings,
        yieldUnit: recipe.yieldUnitHint === "unidades" ? "un" : "porciones",
        procedure: recipe.procedure.map((s) => s.trim()).filter(Boolean),
        observations: recipe.notes,
        ingredients,
        ...(origin ? { origin } : {}),
      },
    }
  })
  return { recipes, newIngredients }
}

/** Un ingrediente del plan como ingrediente de la base (para emparejar y para costear). */
export function asIngredient(plan: NewIngredientPlan, id = plan.tempId, now = new Date().toISOString()): Ingredient {
  return {
    id,
    name: plan.name,
    category: plan.category,
    unit: plan.unit,
    pricing: { purchasePrice: plan.price, netContent: 1, pricePerUnit: plan.price, lastUpdated: now },
    supplier: "",
    metadata: { createdAt: now, updatedAt: now, version: 1 },
  }
}

export interface BulkPricingDefaults {
  pricingMethod: PricingMethod
  targetFoodCostPercent: number
  percentages: PricingPercentages
  ctx: PricingContext
}

/** La receta lista para guardar: filas como las de la Ficha, costo total y por porción, y precio sugerido. */
export function buildImportedRecipe(
  pending: PendingRecipeImport,
  available: Ingredient[],
  pricing: BulkPricingDefaults,
  businessId: string,
  id: string,
  now = new Date().toISOString(),
): Recipe {
  const ingredients = buildImportedRows(pending.ingredients, available).map((row, i) => ({ ...row, cost: row.extension ?? 0, originalIndex: i }))
  const totalCost = ingredients.reduce((sum, row) => sum + (row.extension || 0), 0)
  const yieldAmount = Math.max(1, pending.yieldAmount || pending.servings || 1)
  const costPerServing = totalCost / yieldAmount
  const recipe: Recipe = {
    id,
    name: pending.name,
    classification: BULK_IMPORT_CLASSIFICATION,
    plate: "INDIVIDUAL",
    servings: Math.max(1, pending.servings || 1),
    yieldAmount,
    yieldUnit: pending.yieldUnit,
    ingredients,
    procedure: pending.procedure,
    totalCost,
    costPerServing,
    pricingConfig: {
      publicServices: pricing.percentages.publicServices,
      marketing: pricing.percentages.marketing,
      operationalCosts: pricing.percentages.operationalCosts,
      laborCosts: pricing.percentages.laborCosts,
      netProfit: pricing.percentages.contributionMargin,
      isv: pricing.percentages.isv,
      isDefault: false,
    },
    ...pricing.percentages,
    pricingMethod: pricing.pricingMethod,
    targetFoodCostPercent: pricing.targetFoodCostPercent,
    businessId,
    metadata: {
      createdAt: now,
      updatedAt: now,
      version: 1,
      ...(pending.origin ? { importedFrom: pending.origin } : {}),
    },
  }
  const unitPrice = suggestedUnitPrice(recipe, costPerServing, pricing.ctx)
  return unitPrice > 0 ? { ...recipe, unitPrice, totalPrice: unitPrice * yieldAmount } : recipe
}

export interface BulkImportResult {
  saved: { id: string; name: string; costPerServing: number; unitPrice: number; ingredients: number; toReview: number }[]
  /** Ya había una receta con ese nombre: no se duplica. */
  skipped: string[]
  failed: string[]
  newIngredients: number
  /** Ingredientes nuevos sin precio: la receta queda con costo parcial hasta ponérselo. */
  withoutPrice: number
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * Crea los ingredientes nuevos (una vez) y guarda las recetas. Si una receta falla, las
 * demás siguen; los ingredientes solo se crean para las recetas que se van a guardar.
 */
export async function saveBulkImport(input: {
  plan: BulkImportPlan
  businessId: string | null | undefined
  existingRecipes: Recipe[]
  base: Ingredient[]
  pricing: BulkPricingDefaults
  addIngredient: (ingredient: Ingredient, businessId?: string | null) => Promise<Ingredient>
  saveRecipe: (recipe: Recipe, businessId?: string | null) => Promise<Recipe>
  onProgress?: (done: number, total: number) => void
}): Promise<BulkImportResult> {
  const business = input.businessId || "main"
  const result: BulkImportResult = { saved: [], skipped: [], failed: [], newIngredients: 0, withoutPrice: 0 }
  const realIds = new Map<string, Ingredient>()
  const taken = [...input.existingRecipes]
  const total = input.plan.recipes.length
  for (const [i, item] of input.plan.recipes.entries()) {
    input.onProgress?.(i, total)
    const name = item.pending.name
    if (!name || taken.some((r) => sameName(r.name, name))) {
      result.skipped.push(name)
      continue
    }
    try {
      // Los nuevos que usa esta receta y aún no existen
      for (const line of item.pending.ingredients) {
        if (!line.ingredientId.startsWith("new:") || realIds.has(line.ingredientId)) continue
        const plan = input.plan.newIngredients.find((n) => n.tempId === line.ingredientId)
        if (!plan) continue
        const created = await input.addIngredient(asIngredient(plan, crypto.randomUUID()), input.businessId)
        realIds.set(plan.tempId, created)
        result.newIngredients++
        if (!(plan.price > 0)) result.withoutPrice++
      }
      const pending: PendingRecipeImport = {
        ...item.pending,
        ingredients: item.pending.ingredients.map((l) => ({ ...l, ingredientId: realIds.get(l.ingredientId)?.id ?? l.ingredientId })),
      }
      const recipe = buildImportedRecipe(pending, [...input.base, ...realIds.values()], input.pricing, business, `recipe-${Date.now()}-${i}`)
      if (!recipe.ingredients.length) throw new Error("sin ingredientes")
      const saved = await input.saveRecipe(recipe, input.businessId)
      taken.push(saved)
      result.saved.push({
        id: saved.id,
        name: saved.name,
        costPerServing: saved.costPerServing,
        unitPrice: saved.unitPrice ?? 0,
        ingredients: saved.ingredients.length,
        toReview: item.toReview,
      })
    } catch (error) {
      console.error("[recipe-import] Varias recetas:", name, error)
      result.failed.push(name)
    }
  }
  input.onProgress?.(total, total)
  return result
}
