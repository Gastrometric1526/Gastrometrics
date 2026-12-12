/**
 * Demo de la portada «Un cambio. Todas tus recetas actualizadas.» (docs/402): tres recetas que
 * usan mantequilla; al mover su precio se recalcula el costo por porción, el food cost, el
 * margen y el precio sugerido con las MISMAS funciones de la app (`foodCostBasePrice`,
 * `roundUpToStep` con el escalón de la moneda). Sin ISV ni comisión, así que el margen es
 * precio − costo, igual que `unitMarginAmount` en ese caso. Precios ficticios, en USD.
 *
 * El precio de venta sigue la regla de la app «el precio solo sube» (docs/162, docs/410): si el
 * costo deja corto el precio, sube al sugerido y el food cost y el margen se calculan con el
 * precio nuevo; si el costo baja, el precio se queda.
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
  /** Precio de venta que tenía la receta antes del cambio. */
  basePrice: number
  /** Precio de venta después del cambio (sube al sugerido si quedó corto). */
  price: number
  foodCostPercent: number
  margin: number
  suggested: number
  /** El costo dejó corto el precio y por eso subió (regla «el precio solo sube», docs/162). */
  short: boolean
}

const round2 = (n: number) => Math.round(n * 100) / 100

export function butterDemo(butterPricePerKg: number): ButterRecipeResult[] {
  const step = getPriceRoundingStep(BUTTER_DEMO.currency)
  return BUTTER_RECIPES.map((r) => {
    const cost = round2(r.otherCost + (r.butterGrams / 1000) * butterPricePerKg)
    const suggested = roundUpToStep(foodCostBasePrice(cost, BUTTER_DEMO.targetFoodCost, 0), step)
    const short = suggested > r.price
    const price = short ? suggested : r.price
    return {
      key: r.key,
      butterGrams: r.butterGrams,
      cost,
      basePrice: r.price,
      price,
      foodCostPercent: Math.round((cost / price) * 1000) / 10,
      margin: round2(price - cost),
      suggested,
      short,
    }
  })
}
