/**
 * Calculadora «Tu tiempo, con tus números» de la portada (docs/372).
 *
 * No promete horas: estima con los datos de la persona cuánto tarda en rehacer a mano las
 * fichas que toca un cambio de precio de un insumo. Suposición visible y editable: cada
 * insumo aparece en 1 de cada 4 recetas (`shareOfRecipesPerIngredient`).
 */

export const TIME_ESTIMATE_CAPS = { recipes: 2000, priceChangesPerMonth: 500, minutesPerSheet: 120, hourlyValue: 100000 } as const
export const DEFAULT_SHARE_OF_RECIPES = 0.25

export interface TimeEstimateInput {
  recipes: number
  priceChangesPerMonth: number
  minutesPerSheet: number
  shareOfRecipesPerIngredient?: number
  hourlyValue?: number
}

export interface TimeEstimate {
  sheetsPerChange: number
  hoursPerMonth: number
  valuePerMonth: number | null
}

/** Número válido y no negativo, con tope; lo demás (vacío, NaN, negativo) cuenta como 0. */
function clean(value: unknown, cap = Infinity): number {
  const n = typeof value === "number" ? value : Number(value)
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.min(n, cap)
}

const round = (n: number, decimals: number) => Math.round(n * 10 ** decimals) / 10 ** decimals

export function estimateRecalcTime({
  recipes,
  priceChangesPerMonth,
  minutesPerSheet,
  shareOfRecipesPerIngredient = DEFAULT_SHARE_OF_RECIPES,
  hourlyValue,
}: TimeEstimateInput): TimeEstimate {
  const r = Math.floor(clean(recipes, TIME_ESTIMATE_CAPS.recipes))
  const changes = clean(priceChangesPerMonth, TIME_ESTIMATE_CAPS.priceChangesPerMonth)
  const minutes = clean(minutesPerSheet, TIME_ESTIMATE_CAPS.minutesPerSheet)
  const share = clean(shareOfRecipesPerIngredient, 1)

  const sheetsPerChange = r >= 1 ? Math.max(1, Math.ceil(r * share)) : 0
  const hoursPerMonth = round((changes * sheetsPerChange * minutes) / 60, 1)
  const hour = clean(hourlyValue, TIME_ESTIMATE_CAPS.hourlyValue)
  const valuePerMonth = hour > 0 ? round(hoursPerMonth * hour, 2) : null
  return { sheetsPerChange, hoursPerMonth, valuePerMonth }
}
