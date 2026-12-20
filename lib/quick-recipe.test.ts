import { describe, expect, it } from "vitest"
import { buildQuickRecipe, quickLineCost } from "./quick-recipe"

const flour = { name: "Harina", bought: 1, buyUnit: "kilogramos" as const, paid: 40, used: 500 }
const eggs = { name: "Huevo", bought: 30, buyUnit: "unidad" as const, paid: 150, used: 4 }

describe("primera receta de la bienvenida (docs/453)", () => {
  it("costo de lo usado: 500 g de 1 kg a 40 = 20; 4 huevos de 30 a 150 = 20", () => {
    expect(quickLineCost(flour)).toBeCloseTo(20, 6)
    expect(quickLineCost(eggs)).toBeCloseTo(20, 6)
    expect(quickLineCost({ ...flour, used: 0 })).toBe(0)
  })
  it("8 porciones: 40 ÷ 8 = 5 por porción; 5 ÷ 30 % = 16.67 → 20 en lempiras", () => {
    const r = buildQuickRecipe({ name: " Pastel ", portions: 8, lines: [flour, eggs] }, "HNL")!
    expect(r.recipe.name).toBe("Pastel")
    expect(r.recipe.totalCost).toBeCloseTo(40, 6)
    expect(r.recipe.costPerServing).toBeCloseTo(5, 6)
    expect(r.recipe.unitPrice).toBe(20)
    // El ingrediente queda en gramos, con su precio por gramo, y la línea apunta a él.
    expect(r.ingredients[0]).toMatchObject({ unit: "gramos", pricing: { purchasePrice: 40, netContent: 1000, pricePerUnit: 0.04 } })
    expect(r.recipe.ingredients[0].ingredientId).toBe(r.ingredients[0].id)
  })
  it("ignora los ingredientes a medias y no arma nada sin nombre, porciones o ingredientes", () => {
    expect(buildQuickRecipe({ name: "Pan", portions: 4, lines: [flour, { ...eggs, name: "" }] }, "HNL")!.ingredients).toHaveLength(1)
    expect(buildQuickRecipe({ name: "", portions: 4, lines: [flour] }, "HNL")).toBeNull()
    expect(buildQuickRecipe({ name: "Pan", portions: 0, lines: [flour] }, "HNL")).toBeNull()
    expect(buildQuickRecipe({ name: "Pan", portions: 4, lines: [{ ...flour, paid: 0 }] }, "HNL")).toBeNull()
  })
})
