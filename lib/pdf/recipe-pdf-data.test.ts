import { describe, it, expect } from "vitest"
import { priceLines, subRecipeSections, wastePercent } from "./recipe-pdf-data"
import type { Recipe, RecipeIngredient } from "@/types/recipe"
import type { Ingredient } from "@/types/ingredient"

const line = (id: string, quantity: number, unitCost: number, unit = "gramos") =>
  ({ id, ingredientId: id, name: id, category: "RES", quantity, unit, measure: unit, cost: 0, unitCost, costPerMeasure: unitCost, extension: quantity * unitCost }) as RecipeIngredient
const make = (over: Partial<Recipe>) =>
  ({ id: "r", name: "Plato", classification: "Parrilla (Grillardin)", servings: 4, yieldAmount: 4, yieldUnit: "porciones", ingredients: [], procedure: [], totalCost: 400, costPerServing: 100, businessId: "main", ...over }) as unknown as Recipe
const amounts = (r: Recipe, fixed = 0) => Object.fromEntries(priceLines(r, fixed).map((l) => [l.key, Number(l.amount.toFixed(2))]))
const sum = (r: Recipe, fixed = 0) => Number(priceLines(r, fixed).reduce((s, l) => s + l.amount, 0).toFixed(2))

describe("desglose completo del precio (docs/430)", () => {
  // Costo 100; rubros 10+10+30+25+0+30 = 105; costo fijo 12; suma 217; comisión 5 % de 230 = 11.50;
  // redondeo 230 − 217 − 11.50 = 1.50.
  const six = make({ pricingMethod: "gastrometrics", unitPrice: 230, publicServices: 10, marketing: 10, operationalCosts: 30, laborCosts: 25, isv: 0, contributionMargin: 30, salesCommissionPercent: 5 })
  it("6 rubros: del costo al precio, con los rubros en 0, el costo fijo, la comisión y el redondeo", () => {
    expect(amounts(six, 12)).toEqual({ cost: 100, publicServices: 10, marketing: 10, operationalCosts: 30, laborCosts: 25, isv: 0, profit: 30, fixed: 12, commission: 11.5, rounding: 1.5 })
    expect(sum(six, 12)).toBe(230)
  })
  it("usa los rubros de la receta y no los de fábrica cuando falta pricingConfig", () => {
    expect(amounts({ ...six, laborCosts: 0 } as Recipe).laborCosts).toBe(0)
  })
  it("con ganancia escrita a mano no inventa rubros", () => {
    const r = make({ pricingMethod: "gastrometrics", unitPrice: 150, customUnitProfit: 48 })
    expect(amounts(r, 12)).toEqual({ cost: 100, customProfit: 48, commission: 0, rounding: 2 })
  })
  it("con precio escrito a mano la diferencia se llama ajuste", () => {
    const r = make({ pricingMethod: "gastrometrics", unitPrice: 180, customUnitPrice: 180, publicServices: 10, marketing: 10, operationalCosts: 30, laborCosts: 25, isv: 0, contributionMargin: 30 })
    expect(amounts(r).manualAdjust).toBe(-25) // 180 − 205
    expect(sum(r)).toBe(180)
  })
  it("Food Cost: costo + ISV + comisión + ganancia = precio", () => {
    const r = make({ pricingMethod: "food_cost", unitPrice: 380, isv: 15, salesCommissionPercent: 5 })
    expect(amounts(r)).toEqual({ cost: 100, isv: 49.57, commission: 19, margin: 211.43 })
    expect(sum(r)).toBe(380)
  })
})

describe("subrecetas por dentro (docs/430)", () => {
  // La salsa rinde 1000 ml y el plato usa 250: un cuarto de cada ingrediente. La salsa usa 200 g
  // de un fondo que rinde 500 g: 200 × 0.25 = 50 g de fondo, un décimo de sus huesos (2000 g → 200 g).
  const fondo = make({ id: "fondo", name: "Fondo", isSubRecipe: true, yieldAmount: 500, yieldUnit: "g", totalCost: 100, ingredients: [line("huesos", 2000, 0.05)] })
  const salsa = make({ id: "salsa", name: "Salsa", isSubRecipe: true, yieldAmount: 1000, yieldUnit: "ml", totalCost: 240, ingredients: [line("vino", 400, 0.5, "mililitros"), line("i-fondo", 200, 0.2)] })
  const ings = [{ id: "i-salsa", recipeId: "salsa" }, { id: "i-fondo", recipeData: { originalRecipeId: "fondo" } }] as unknown as Ingredient[]
  const plato = make({ ingredients: [line("lomo", 700, 0.4), line("i-salsa", 250, 0.24, "mililitros")] })

  it("lista cada subreceta, también las de adentro, con lo que usa este plato", () => {
    const s = subRecipeSections(plato, ings, [fondo, salsa])
    expect(s.map((x) => x.recipe.id)).toEqual(["salsa", "fondo"])
    expect(s[0].lines.map((l) => [l.name, l.quantity, l.extension])).toEqual([["vino", 100, 50], ["i-fondo", 50, 10]])
    expect(s[0].used).toBe(250)
    expect(s[1].used).toBe(50)
    expect(s[1].lines[0].quantity).toBeCloseTo(200)
    expect(s[1].cost).toBeCloseTo(10)
  })
  it("una subreceta que se contiene a sí misma no se queda dando vueltas", () => {
    const loop = { ...salsa, ingredients: [line("i-salsa", 10, 1)] } as Recipe
    expect(subRecipeSections(plato, ings, [loop])).toHaveLength(1)
  })
  it("sin subrecetas no hay nada que mostrar", () => {
    expect(subRecipeSections(make({ ingredients: [line("lomo", 1, 1)] }), ings, [salsa])).toEqual([])
  })
})

it("merma: 10 kg comprados y 8 aprovechables = 20 %", () => {
  expect(wastePercent({ originalNetContent: 10, pricing: { netContent: 8 } } as unknown as Ingredient)).toBeCloseTo(20)
  expect(wastePercent(undefined)).toBe(0)
})
