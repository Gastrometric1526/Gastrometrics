/**
 * Datos de la copia administrativa (docs/430): de qué está hecho el precio, de qué está hecha cada
 * subreceta y la merma de cada ingrediente. No calcula nada nuevo: usa las mismas reglas de la Ficha
 * (lib/recipe-pricing.ts) y del consumo (lib/recipe-consumption.ts).
 */
import type { Recipe, RecipeIngredient } from "@/types/recipe"
import type { Ingredient } from "@/types/ingredient"
import { priceBreakdown, saleCommissionAmount } from "@/lib/recipe-pricing"
import { taxIncludedIn } from "@/lib/food-cost-pricing"
import { customerPaysFor, taxPercentInPrice } from "@/lib/recipe-tax"
import { indexById, mermaGrossFactor, recipeBaseYield } from "@/lib/recipe-consumption"
import { linesToShow } from "@/lib/recipe-lines"
import { DEFAULT_PRICING_PERCENTAGES } from "@/lib/pricing-percentages"

export type PriceLineKey =
  | "cost"
  | "publicServices"
  | "marketing"
  | "operationalCosts"
  | "laborCosts"
  | "isv"
  | "profit"
  | "customProfit"
  | "fixed"
  | "commission"
  | "margin"
  | "rounding"
  | "manualAdjust"

export interface PriceLine {
  key: PriceLineKey
  /** Dinero por unidad vendida. */
  amount: number
  /** % con el que se calculó (del costo en los rubros; del precio en ISV de Food Cost y comisión). */
  percent?: number
}

/** Del costo al precio de venta, por unidad: las líneas siempre suman el precio. */
export function priceLines(recipe: Recipe, fixedCostPerPlate = 0): PriceLine[] {
  const cost = (recipe.totalCost || 0) / (recipe.yieldAmount || 1)
  const price = recipe.unitPrice || 0
  const commissionPercent = recipe.salesCommissionPercent || 0

  if (recipe.pricingMethod === "food_cost" && price > 0) {
    const parts = priceBreakdown(recipe, price, cost)
    return [
      { key: "cost", amount: parts.cost },
      { key: "isv", amount: parts.isv, percent: taxPercentInPrice(recipe) },
      { key: "commission", amount: parts.commission, percent: commissionPercent },
      { key: "margin", amount: parts.margin },
    ]
  }

  const config = recipe.pricingConfig
  const rubro = (key: PriceLineKey, percent: number): PriceLine => ({ key, percent, amount: cost * (percent / 100) })
  const lines: PriceLine[] = [{ key: "cost", amount: cost }]
  if (recipe.customUnitProfit && recipe.customUnitProfit > 0) {
    // La ganancia escrita a mano reemplaza los rubros y el costo fijo, igual que en la Ficha.
    lines.push({ key: "customProfit", amount: recipe.customUnitProfit })
  } else {
    const d = DEFAULT_PRICING_PERCENTAGES
    lines.push(
      rubro("publicServices", recipe.publicServices ?? config?.publicServices ?? d.publicServices),
      rubro("marketing", recipe.marketing ?? config?.marketing ?? d.marketing),
      rubro("operationalCosts", recipe.operationalCosts ?? config?.operationalCosts ?? d.operationalCosts),
      rubro("laborCosts", recipe.laborCosts ?? config?.laborCosts ?? d.laborCosts),
      ...(recipe.taxMode ? [] : [rubro("isv", recipe.isv ?? config?.isv ?? d.isv)]),
      rubro("profit", recipe.contributionMargin ?? config?.netProfit ?? d.contributionMargin),
      { key: "fixed", amount: fixedCostPerPlate },
    )
  }
  // Con perfil fiscal el impuesto va sobre el precio, no sobre el costo (docs/437).
  if (recipe.taxMode) lines.push({ key: "isv", amount: taxIncludedIn(price, taxPercentInPrice(recipe)), percent: taxPercentInPrice(recipe) })
  lines.push({ key: "commission", amount: saleCommissionAmount(customerPaysFor(recipe, price), recipe), percent: commissionPercent })
  if (price > 0) {
    const rest = price - lines.reduce((sum, l) => sum + l.amount, 0)
    lines.push({ key: recipe.customUnitPrice ? "manualAdjust" : "rounding", amount: rest })
  }
  return lines
}

export interface SubRecipeSection {
  recipe: Recipe
  /** Cuánto usa este plato, en la unidad de la línea. */
  used: number
  unit: string
  /** Ingredientes de la subreceta con la cantidad y el costo que tocan a este plato. */
  lines: RecipeIngredient[]
  cost: number
}

/** Receta de la que sale un ingrediente, si es una subreceta. */
export const subRecipeIdOf = (ingredient: Ingredient | undefined): string | null =>
  ingredient?.recipeId || ingredient?.recipeData?.originalRecipeId || null

/** Cada subreceta del plato abierta en sus ingredientes; las que llevan otras adentro, seguidas de ellas. */
export function subRecipeSections(recipe: Recipe, ingredients: Ingredient[], recipes: Recipe[]): SubRecipeSection[] {
  const ingredientsById = indexById(ingredients)
  const recipesById = indexById(recipes)
  const sections: SubRecipeSection[] = []
  const open = (lines: RecipeIngredient[], path: string[]) => {
    for (const line of lines) {
      const id = line.ingredientId ? subRecipeIdOf(ingredientsById.get(line.ingredientId)) : null
      const sub = id ? recipesById.get(id) : undefined
      if (!sub || path.includes(sub.id) || !(line.quantity > 0)) continue
      const factor = line.quantity / recipeBaseYield(sub)
      const own = linesToShow(sub, ingredientsById).map((l) => ({
        ...l,
        quantity: l.quantity * factor,
        extension: (l.extension || l.quantity * (l.unitCost || 0)) * factor,
      }))
      sections.push({ recipe: sub, used: line.quantity, unit: line.unit, lines: own, cost: own.reduce((s, l) => s + l.extension, 0) })
      open(own, [...path, sub.id])
    }
  }
  open(recipe.ingredients ?? [], [recipe.id])
  return sections
}

/** % de lo comprado que se pierde por merma (0 si no tiene). */
export function wastePercent(ingredient: Ingredient | undefined): number {
  return ingredient ? (1 - 1 / mermaGrossFactor(ingredient)) * 100 : 0
}
