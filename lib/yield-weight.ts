import { compactRecipeQuantity } from "@/lib/recipe-quantity"
/**
 * Physical input-yield estimates. Never equate grams, ml and portions. A complete
 * estimate needs all non-empty, positive recipe lines in the requested dimension.
 * Cooking losses (evaporation, straining, etc.) are not known here; a measured final
 * yield entered by the chef overrides this estimate.
 */
const MASS: Record<string, number> = {
  gramos: 1, g: 1,
  kilogramos: 1000, kg: 1000,
  onzas: 28.349523125, oz: 28.349523125,
  libras: 453.59237, lb: 453.59237,
}
const VOLUME: Record<string, number> = {
  mililitros: 1, ml: 1,
  litros: 1000, l: 1000,
  "onzas líquidas": 29.5735295625, "onzas fluidas": 29.5735295625, "fl oz": 29.5735295625,
  galones: 3785.411784, gal: 3785.411784,
}
type YieldLine = { quantity?: number; unit?: string; ingredientId?: string | null; name?: string }

function completePhysicalTotal(lines: YieldLine[] | undefined, factors: Record<string, number>): number {
  let total = 0
  for (const line of lines ?? []) {
    const quantity = line.quantity ?? 0
    // Empty editor rows do not prevent an estimate. Unlinked populated rows, unknown
    // units or incomplete selected ingredients do: a partial denominator understates yield.
    if (!(quantity > 0)) {
      if (line.ingredientId || line.name?.trim()) return 0
      continue
    }
    if (!Number.isFinite(quantity) || line.ingredientId === null) return 0
    const factor = factors[(line.unit || "").trim().toLowerCase()]
    if (!factor) return 0
    total += quantity * factor
  }
  return Number.isFinite(total) ? total : 0
}

export function estimateYieldWeightGrams(lines: YieldLine[] | undefined, multiplier = 1): number {
  return completePhysicalTotal(lines, MASS) * multiplier
}

export function formatYieldWeight(grams: number): string {
  if (!(grams > 0) || !Number.isFinite(grams)) return ""
  const amount = grams >= 1000 ? grams / 1000 : grams
  return `${compactRecipeQuantity(amount)} ${grams >= 1000 ? "kg" : "g"}`
}

/** Estimate only a measurable, compatible physical yield; no assumed density or count. */
export function fallbackYield(lines: YieldLine[] | undefined, yieldUnit: string | undefined, multiplier = 1): number {
  const unit = (yieldUnit || "").toLowerCase()
  if (MASS[unit]) return completePhysicalTotal(lines, MASS) * multiplier / MASS[unit]
  if (VOLUME[unit]) return completePhysicalTotal(lines, VOLUME) * multiplier / VOLUME[unit]
  return 0
}
