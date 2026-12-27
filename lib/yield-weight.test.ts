import { describe, expect, it } from "vitest"
import { estimateYieldWeightGrams, formatYieldWeight, fallbackYield } from "./yield-weight"
import { recipeMeasuredYield, safeScaleMultiplier } from "./yield-units"
import { compactRecipeQuantity } from "./recipe-quantity"

describe("physical production yield", () => {
  const mass = [{ quantity: .16, unit: "kilogramos" }, {quantity: .04, unit: "kilogramos"}, {quantity: 50, unit: "gramos"}]
  it("only estimates complete dimensionally compatible ingredient quantities", () => {
    expect(estimateYieldWeightGrams(mass)).toBeCloseTo(250)
    expect(estimateYieldWeightGrams(mass, 10)).toBeCloseTo(2500)
    expect(estimateYieldWeightGrams([...mass, {quantity: .03, unit: "litros"}])).toBe(0)
    expect(estimateYieldWeightGrams([...mass, {quantity: 2, unit: "unidad"}])).toBe(0)
    expect(estimateYieldWeightGrams([...mass, {ingredientId: "pending", quantity: 0, unit: "gramos"}])).toBe(0)
    expect(fallbackYield([{quantity: 1.5, unit: "litros"}, {quantity: 200, unit: "mililitros"}], "ml")).toBe(1700)
    expect(fallbackYield(mass, "un")).toBe(0)
  })
  it("prefers measured final yield and scales to the target once", () => {
    const base = recipeMeasuredYield({yieldAmount: 200, yieldUnit: "g", ingredients: mass})
    expect(base).toBe(200)
    expect(base * safeScaleMultiplier(300, "g", base)).toBe(300)
    const estimate = recipeMeasuredYield({yieldAmount: 0, yieldUnit: "g", ingredients: mass})
    expect(estimate * safeScaleMultiplier(500, "g", estimate)).toBe(500)
    expect(recipeMeasuredYield({yieldAmount: 0, yieldUnit: "un", ingredients: mass})).toBe(0)
  })
  it("shows a compact number without destroying internal precision", () => {
    expect(formatYieldWeight(280)).toBe("280 g")
    expect(formatYieldWeight(2800)).toBe("2.8 kg")
    expect(formatYieldWeight(0)).toBe("")
    expect(compactRecipeQuantity(1.23456)).toBe("1.23")
    expect(compactRecipeQuantity(.001)).toBe("<0.01")
    expect(compactRecipeQuantity(12)).toBe("12")
  })
})
