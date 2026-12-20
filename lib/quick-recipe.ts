/**
 * «Costea tu primera receta» de la bienvenida (docs/453): nombre, pocos ingredientes con lo que se
 * compra, lo que se paga y lo que se usa, y cuántas porciones salen. Da el costo y el precio con
 * las mismas funciones que la Ficha Técnica y guarda ingredientes y receta de verdad.
 */
import { generateId } from "@/lib/utils"
import { convertBetweenUnits } from "@/lib/utils/calculations"
import { suggestedUnitPrice } from "@/lib/recipe-pricing"
import { DEFAULT_PRICING_METHOD, DEFAULT_TARGET_FOOD_COST_PERCENT } from "@/types/business"
import { defaultPricingConfig, type Recipe, type RecipeIngredient } from "@/types/recipe"
import type { Ingredient, Unit } from "@/types/ingredient"

/** Cómo se compra y en qué unidad se usa en la receta: kilos → gramos, litros → mililitros… */
export const QUICK_UNITS = [
  { buy: "kilogramos", use: "gramos" },
  { buy: "libras", use: "onzas" },
  { buy: "litros", use: "mililitros" },
  { buy: "unidad", use: "unidad" },
] as const satisfies readonly { buy: Unit; use: Unit }[]

export type QuickBuyUnit = (typeof QUICK_UNITS)[number]["buy"]
export const quickUseUnit = (buy: QuickBuyUnit): Unit => QUICK_UNITS.find((u) => u.buy === buy)!.use

export interface QuickLine {
  name: string
  bought: number
  buyUnit: QuickBuyUnit
  paid: number
  used: number
}

export const quickLineReady = (l: QuickLine) => l.name.trim() !== "" && l.bought > 0 && l.paid > 0 && l.used > 0

/** Lo que cuesta lo usado de un ingrediente. */
export function quickLineCost(l: Omit<QuickLine, "name">): number {
  if (!(l.bought > 0) || !(l.paid > 0) || !(l.used > 0)) return 0
  return (l.paid / convertBetweenUnits(l.bought, l.buyUnit, quickUseUnit(l.buyUnit))) * l.used
}

export interface QuickRecipeInput {
  name: string
  portions: number
  lines: QuickLine[]
}

/** null mientras falte el nombre, las porciones o un ingrediente completo. */
export function buildQuickRecipe(input: QuickRecipeInput, currencyCode: string, now = new Date().toISOString()): { ingredients: Ingredient[]; recipe: Recipe } | null {
  const portions = Math.floor(input.portions)
  const lines = input.lines.filter(quickLineReady)
  if (!input.name.trim() || !(portions > 0) || lines.length === 0) return null
  const metadata = { createdAt: now, updatedAt: now, version: 1 }

  const ingredients: Ingredient[] = lines.map((l) => {
    const unit = quickUseUnit(l.buyUnit)
    const netContent = convertBetweenUnits(l.bought, l.buyUnit, unit)
    return {
      id: generateId(),
      name: l.name.trim(),
      category: "OTROS",
      unit,
      supplier: "",
      pricing: { purchasePrice: l.paid, netContent, pricePerUnit: l.paid / netContent, lastUpdated: now },
      metadata,
    }
  })
  const recipeLines: RecipeIngredient[] = lines.map((l, i) => {
    const { id: ingredientId, unit, pricing } = ingredients[i]
    const extension = pricing.pricePerUnit * l.used
    return {
      id: generateId(),
      ingredientId,
      name: l.name.trim(),
      category: "OTROS",
      quantity: l.used,
      unit,
      measure: unit,
      cost: extension,
      unitCost: pricing.pricePerUnit,
      costPerMeasure: pricing.pricePerUnit,
      extension,
      originalIndex: i,
    }
  })
  const totalCost = recipeLines.reduce((sum, l) => sum + (l.extension || 0), 0)
  const recipe: Recipe = {
    id: generateId(),
    name: input.name.trim(),
    classification: "Línea caliente (Cuisine chaude)",
    plate: "INDIVIDUAL",
    servings: portions,
    yieldAmount: portions,
    yieldUnit: "porciones",
    ingredients: recipeLines,
    procedure: [],
    totalCost,
    costPerServing: totalCost / portions,
    pricingConfig: defaultPricingConfig,
    pricingMethod: DEFAULT_PRICING_METHOD,
    targetFoodCostPercent: DEFAULT_TARGET_FOOD_COST_PERCENT,
    businessId: "main",
    metadata,
  }
  const unitPrice = suggestedUnitPrice(recipe, totalCost / portions, { currencyCode })
  return { ingredients, recipe: { ...recipe, unitPrice, totalPrice: unitPrice * portions } }
}
