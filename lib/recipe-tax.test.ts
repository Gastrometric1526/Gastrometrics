/** Impuesto en el precio de la receta (docs/437). Calculado a mano. */
import { describe, expect, it } from "vitest"
import type { Recipe } from "@/types/recipe"
import { suggestedUnitPrice, unitCostPercent, unitMarginAmount, unitMarginPercent, priceBreakdown } from "./recipe-pricing"
import { priceLines } from "./pdf/recipe-pdf-data"
import { customerPaysFor, priceTaxPercent, taxPercentInPrice } from "./recipe-tax"
import { applyTax, newRecipeTax, taxSpecFor, type TaxProfile } from "./tax"
import { recipeTargetFoodCost } from "./services/notify-engagement"

const r = (over: Partial<Recipe>): Recipe =>
  ({ id: "r", name: "Plato", yieldAmount: 1, totalCost: 100, publicServices: 10, marketing: 10, operationalCosts: 30, laborCosts: 25, contributionMargin: 25, isv: 15, classification: "Parrilla (Grillardin)", ...over }) as Recipe
const USD = { currencyCode: "USD" }
const profile = (over: Partial<TaxProfile> = {}): TaxProfile => ({
  chargesTax: true,
  pricesIncludeTax: true,
  categories: [
    { id: "food", name: "Comida", rates: [{ percent: 15, from: "2026-01-01" }] },
    { id: "beer", name: "Alcohol", rates: [{ percent: 18, from: "2026-01-01" }] },
  ],
  defaultCategoryId: "food",
  purchaseRecoverable: "none",
  ...over,
})
const DAY = "2026-12-19"

describe("recetas de antes: nada cambia", () => {
  it("6 rubros: el ISV sigue siendo un rubro del costo", () => {
    // 100 × (1 + 1.00 + 0.15) = 215
    expect(suggestedUnitPrice(r({ pricingMethod: "gastrometrics" }), 100, USD)).toBe(215)
    expect(priceTaxPercent(r({ pricingMethod: "gastrometrics" }))).toBe(0)
  })
  it("Food Cost: el ISV va dentro del precio", () => {
    expect(taxPercentInPrice(r({ pricingMethod: "food_cost" }))).toBe(15)
    expect(unitMarginPercent(r({ pricingMethod: "food_cost" }), 230, 65)).toBeCloseTo(67.5, 6)
  })
})

describe("6 rubros con perfil: el impuesto se suma sobre el precio", () => {
  const included = r({ pricingMethod: "gastrometrics", taxMode: "included" })
  const added = r({ pricingMethod: "gastrometrics", taxMode: "added" })
  it("incluido: (100 + 100) × 1.15 = 230", () => {
    expect(suggestedUnitPrice(included, 100, USD)).toBe(230)
    expect(unitMarginAmount(included, 230, 100)).toBeCloseTo(100, 6)
    expect(unitCostPercent(included, 230, 100)).toBeCloseTo(50, 6)
  })
  it("aparte: el precio es 200 y el cliente paga 230; el margen es el mismo", () => {
    expect(suggestedUnitPrice(added, 100, USD)).toBe(200)
    expect(customerPaysFor(added, 200)).toBeCloseTo(230, 6)
    expect(unitMarginAmount(added, 200, 100)).toBeCloseTo(100, 6)
    expect(unitCostPercent(added, 200, 100)).toBeCloseTo(50, 6)
  })
  it("con comisión del 10 % sobre lo que paga el cliente, queda lo mismo en las dos formas", () => {
    const c = { salesCommissionPercent: 10 }
    // neto N: N − 0.10 × 1.15 N = 200 → N = 225.99; con impuesto 259.89 → a 0.50: 260
    const pi = suggestedUnitPrice({ ...included, ...c }, 100, USD)
    const pa = suggestedUnitPrice({ ...added, ...c }, 100, USD)
    expect([pi, pa]).toEqual([260, 226])
    expect(unitMarginAmount({ ...added, ...c }, 226, 100)).toBeCloseTo(226 - 25.99 - 100, 6)
  })
  it("el desglose del PDF suma el precio y el impuesto ya no es un rubro del costo", () => {
    const lines = priceLines({ ...included, unitPrice: 230 })
    expect(lines.reduce((s, l) => s + l.amount, 0)).toBeCloseTo(230, 6)
    expect(lines.find((l) => l.key === "isv")!.amount).toBeCloseTo(30, 6)
    expect(priceBreakdown(included, 230, 100).margin).toBeCloseTo(100, 6)
  })
})

it("Food Cost aparte: costo 30 al 30 % → 100, el cliente paga 115, margen 70 %", () => {
  const x = r({ pricingMethod: "food_cost", targetFoodCostPercent: 30, taxMode: "added" })
  expect(suggestedUnitPrice(x, 30, USD)).toBe(100)
  expect(customerPaysFor(x, 100)).toBeCloseTo(115, 6)
  expect(unitMarginPercent(x, 100, 30)).toBeCloseTo(70, 6)
})

describe("lo que se cobra", () => {
  it("la receta «aparte» suma su impuesto; la «incluida» no lo cobra dos veces", () => {
    const added = r({ pricingMethod: "food_cost", taxMode: "added" })
    expect(applyTax(100, taxSpecFor({ recipe: added }, [added], profile({ pricesIncludeTax: false }), DAY))).toMatchObject({ net: 100, tax: 15, gross: 115 })
    // El negocio cambió a «incluido» después: esta receta sigue siendo sin impuesto y se le suma.
    expect(applyTax(100, taxSpecFor({ recipe: added }, [added], profile(), DAY))).toMatchObject({ gross: 115 })
    const inc = r({ pricingMethod: "gastrometrics", taxMode: "included" })
    expect(applyTax(230, taxSpecFor({ recipe: inc }, [inc], profile({ pricesIncludeTax: false }), DAY))).toMatchObject({ net: 200, gross: 230 })
  })
  it("la categoría elegida en la receta manda sobre la de su clasificación; si ya no existe, la de siempre", () => {
    const x = r({ taxMode: "included", taxCategoryId: "beer" })
    expect(taxSpecFor({ recipe: x }, [x], profile(), DAY).parts[0]).toMatchObject({ id: "beer", percent: 18 })
    const gone = r({ taxMode: "included", taxCategoryId: "borrada" })
    expect(taxSpecFor({ recipe: gone }, [gone], profile(), DAY).parts[0].id).toBe("food")
  })
})

it("una receta nueva toma el impuesto del perfil; una subreceta o un negocio sin perfil, no", () => {
  expect(newRecipeTax(profile(), { classification: "x" }, DAY)).toEqual({ taxMode: "included", isv: 15 })
  expect(newRecipeTax(profile({ pricesIncludeTax: false }), {}, DAY).taxMode).toBe("added")
  expect(newRecipeTax(profile(), { isSubRecipe: true }, DAY)).toEqual({})
  expect(newRecipeTax(null, {}, DAY)).toEqual({})
  expect(newRecipeTax(profile({ chargesTax: false }), {}, DAY)).toEqual({})
})

it("el aviso de margen usa el mismo objetivo: 100 ÷ 230 incluido, 100 ÷ 200 aparte", () => {
  const row = { method: "gastrometrics", target: null, ps: 10, mk: 10, op: 30, lb: 25, isv: 15, cm: 25 }
  expect(recipeTargetFoodCost({ ...row, tm: "included" })).toBeCloseTo(43.478, 3)
  expect(recipeTargetFoodCost({ ...row, tm: "added" })).toBeCloseTo(50, 6)
  expect(recipeTargetFoodCost({ ...row, tm: null })).toBeCloseTo(100 / 2.15, 6)
})
