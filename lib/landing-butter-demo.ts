/**
 * Demo de la portada «Un cambio. Todas tus recetas actualizadas.» (docs/402): tres recetas que
 * usan mantequilla; al mover su precio se recalcula el costo por porción, el food cost, el
 * margen y el precio sugerido con las MISMAS funciones de la app (`foodCostBasePrice`,
 * `roundUpToStep` con el escalón de la moneda). Sin ISV ni comisión, así que el margen es
 * precio − costo, igual que `unitMarginAmount` en ese caso. Precios ficticios, en USD.
 */
import { foodCostBasePrice } from "@/lib/food-cost-pricing"
import { getPriceRoundingStep, roundUpToStep } from "@/lib/price-rounding"

export const BUTTER_DEMO = { min: 4, max: 16, step: 0.5, initial: 8, targetFoodCost: 30, currency: "USD" } as const

export const BUTTER_RECIPES = [
  { key: "brownie", butterGrams: 25, otherCost: 0.35, price: 2.5 },
  { key: "cookies", butterGrams: 15, otherCost: 0.12, price: 1.0 },
  { key: "croissant", butterGrams: 30, otherCost: 0.2, price: 2.0 },
] as const

export type ButterRecipeKey = (typeof BUTTER_RECIPES)[number]["key"]

export interface ButterRecipeResult {
  key: ButterRecipeKey
  butterGrams: number
  cost: number
  price: number
  foodCostPercent: number
  margin: number
  suggested: number
  /** El costo dejó corto el precio: el sugerido es mayor (regla «el precio solo sube», docs/162). */
  short: boolean
}

const round2 = (n: number) => Math.round(n * 100) / 100

export function butterDemo(butterPricePerKg: number): ButterRecipeResult[] {
  const step = getPriceRoundingStep(BUTTER_DEMO.currency)
  return BUTTER_RECIPES.map((r) => {
    const cost = round2(r.otherCost + (r.butterGrams / 1000) * butterPricePerKg)
    const suggested = roundUpToStep(foodCostBasePrice(cost, BUTTER_DEMO.targetFoodCost, 0), step)
    return {
      key: r.key,
      butterGrams: r.butterGrams,
      cost,
      price: r.price,
      foodCostPercent: Math.round((cost / r.price) * 1000) / 10,
      margin: round2(r.price - cost),
      suggested,
      short: suggested > r.price,
    }
  })
}
