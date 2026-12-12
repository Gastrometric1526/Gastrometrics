import { describe, it, expect } from "vitest"
import type { Ingredient } from "@/types/ingredient"
import type { Recipe } from "@/types/recipe"
import { parseRecipeText } from "./parse-recipe"
import { collectRecipes } from "./split-recipes"
import { planBulkImport, saveBulkImport, buildImportedRecipe, type BulkPricingDefaults } from "./bulk-import"
import { DEFAULT_PRICING_PERCENTAGES } from "@/lib/pricing-percentages"

const now = "2026-12-12T00:00:00.000Z"
const ing = (id: string, name: string, unit: Ingredient["unit"], price: number): Ingredient => ({
  id,
  name,
  category: "OTROS",
  unit,
  pricing: { purchasePrice: price, netContent: 1, pricePerUnit: price, lastUpdated: now },
  supplier: "",
  metadata: { createdAt: now, updatedAt: now, version: 1 },
})

// Base: harina a 20 el kg, chocolate a 0.2 el g, tomate a 30 el kg.
const BASE = [ing("harina", "Harina", "kilogramos", 20), ing("choco", "Chocolate", "gramos", 0.2), ing("tomate", "Tomate", "kilogramos", 30)]

const DOC = `Pan
Rinde: 4 porciones
Ingredientes:
500 g de harina
10 g de sal
Preparación:
1. Mezclar y hornear.

Brownies
Porciones: 10
Ingredientes:
200 g de chocolate
3 huevos
Preparación:
1. Derretir y hornear.

Salsa
Ingredientes:
1 kg de tomate
5 g de sal
Preparación:
Cocinar.`

// 6 rubros sobre el costo, para que el precio sea fácil de calcular a mano.
const PRICING: BulkPricingDefaults = {
  pricingMethod: "food_cost",
  targetFoodCostPercent: 30,
  percentages: DEFAULT_PRICING_PERCENTAGES,
  ctx: { currencyCode: "USD" },
}

describe("traer varias recetas de un documento (docs/415)", () => {
  const parsed = collectRecipes([DOC]).map(parseRecipeText)

  it("los ingredientes nuevos se crean una sola vez aunque salgan en varias recetas", () => {
    const plan = planBulkImport(parsed, BASE, "es")
    expect(plan.recipes.map((r) => r.pending.name)).toEqual(["Pan", "Brownies", "Salsa"])
    // sal (en Pan y en Salsa) y huevos: dos nuevos, no tres
    expect(plan.newIngredients.map((n) => n.name).sort()).toEqual(["Huevos", "Sal"])
    const salId = plan.newIngredients.find((n) => n.name === "Sal")!.tempId
    expect(plan.recipes[0].pending.ingredients.some((l) => l.ingredientId === salId)).toBe(true)
    expect(plan.recipes[2].pending.ingredients.some((l) => l.ingredientId === salId)).toBe(true)
    // 500 g contra una harina en kg = 0.5
    expect(plan.recipes[0].pending.ingredients[0]).toMatchObject({ ingredientId: "harina", quantity: 0.5 })
  })

  it("cada receta se guarda con su costo y su precio sugerido", async () => {
    const plan = planBulkImport(parsed, BASE, "es")
    const created: Ingredient[] = []
    const saved: Recipe[] = []
    const result = await saveBulkImport({
      plan,
      businessId: "main",
      existingRecipes: [],
      base: BASE,
      pricing: PRICING,
      addIngredient: async (i) => (created.push(i), i),
      saveRecipe: async (r) => (saved.push(r), r),
    })
    expect(result.failed).toEqual([])
    expect(saved.map((r) => r.name)).toEqual(["Pan", "Brownies", "Salsa"])
    expect(created).toHaveLength(2)
    expect(result.newIngredients).toBe(2)
    expect(result.withoutPrice).toBe(2)
    // Pan: 0.5 kg × 20 = 10 (la sal nueva aún sin precio) ÷ 4 porciones = 2.5 la porción
    expect(saved[0].totalCost).toBeCloseTo(10, 9)
    expect(saved[0].costPerServing).toBeCloseTo(2.5, 9)
    // Food cost 30 %: 2.5 ÷ 0.30 = 8.33 → 8.50 (escalón de 0.50 en USD)
    expect(saved[0].unitPrice).toBe(8.5)
    // Brownies: 200 g × 0.2 = 40 ÷ 10 = 4 → 13.33 → 13.50
    expect(saved[1].costPerServing).toBeCloseTo(4, 9)
    expect(saved[1].unitPrice).toBe(13.5)
    // Salsa: 1 kg × 30 = 30, rinde 1
    expect(saved[2].totalCost).toBeCloseTo(30, 9)
    // La sal de la salsa es la misma que creó el pan
    const salPan = saved[0].ingredients.find((l) => l.name === "Sal")!.ingredientId
    const salSalsa = saved[2].ingredients.find((l) => l.name === "Sal")!.ingredientId
    expect(salPan).toBe(salSalsa)
    expect(salPan).not.toMatch(/^new:/)
  })

  it("con precios escritos en la ficha, los ingredientes nuevos entran con precio y la receta con costo", async () => {
    const doc = `Pan de ajo
Rinde: 4 porciones
Ingredientes:
Harinaqz 500 g $0.02
Salqz 10 g $0.01
Preparación:
1. Mezclar.

Salsa roja
Ingredientes:
Tomateqz 1000 g $0.03
Salqz 5 g $0.01
Preparación:
Cocinar.`
    const plan = planBulkImport(collectRecipes([doc]).map(parseRecipeText), [], "es")
    // Entran en kilos, como al importar una sola receta: 0.02 el gramo = 20 el kg
    expect(plan.newIngredients.map((n) => [n.name, n.unit, n.price])).toEqual([
      ["Harinaqz", "kilogramos", 20],
      ["Salqz", "kilogramos", 10],
      ["Tomateqz", "kilogramos", 30],
    ])
    const saved: Recipe[] = []
    const result = await saveBulkImport({
      plan,
      businessId: "main",
      existingRecipes: [],
      base: [],
      pricing: PRICING,
      addIngredient: async (i) => i,
      saveRecipe: async (r) => (saved.push(r), r),
    })
    expect(result.withoutPrice).toBe(0)
    // 500 × 0.02 + 10 × 0.01 = 10.10, ÷ 4 = 2.525
    expect(saved[0].totalCost).toBeCloseTo(10.1, 9)
    expect(saved[0].costPerServing).toBeCloseTo(2.525, 9)
    // 1000 × 0.03 + 5 × 0.01 = 30.05
    expect(saved[1].totalCost).toBeCloseTo(30.05, 9)
  })

  it("una receta con el mismo nombre que una existente no se duplica", async () => {
    const plan = planBulkImport(parsed, BASE, "es")
    const existing = buildImportedRecipe(plan.recipes[1].pending, BASE, PRICING, "main", "old")
    const result = await saveBulkImport({
      plan,
      businessId: "main",
      existingRecipes: [existing],
      base: BASE,
      pricing: PRICING,
      addIngredient: async (i) => i,
      saveRecipe: async (r) => r,
    })
    expect(result.saved.map((r) => r.name)).toEqual(["Pan", "Salsa"])
    expect(result.skipped).toEqual(["Brownies"])
    // Huevos solo los usaban los Brownies: no se crean
    expect(result.newIngredients).toBe(1)
  })
})
