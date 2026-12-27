import { describe, it, expect } from "vitest"
import { generateRecipePDF } from "./recipe-pdf-generator"
import type { Recipe } from "@/types/recipe"

// El rediseño de la copia administrativa (docs/429) solo cambia el dibujo: las cifras calculadas
// a mano para este plato tienen que seguir saliendo, y la copia de cocina nunca lleva dinero.
// Costo 400 ÷ 4 = 100 · precio 380 · ISV 15 % incluido: 380 − 380 ÷ 1.15 = 49.57 · comisión 5 % = 19
// Ganancia = 380 − 49.57 − 19 − 100 = 211.43; × 4 = 845.74 · costo % = 100 ÷ 330.43 = 30.26 %
const recipe = {
  id: "r1", name: "Lomo", classification: "Carnes y asados (Rôtisseur)", servings: 4, yieldAmount: 4, yieldUnit: "porciones",
  ingredients: [
    { id: "a", ingredientId: "a", name: "Lomo de res", category: "CARNES", quantity: 720, unit: "gramos", measure: "g", cost: 0, unitCost: 0.5, costPerMeasure: 0.5, extension: 360 },
    { id: "b", ingredientId: "b", name: "Mantequilla", category: "LÁCTEOS", quantity: 40, unit: "gramos", measure: "g", cost: 0, unitCost: 1, costPerMeasure: 1, extension: 40 },
  ],
  procedure: ["Sellar"], totalCost: 400, costPerServing: 100, unitPrice: 380, pricingMethod: "food_cost", targetFoodCostPercent: 30, isv: 15, salesCommissionPercent: 5,
  businessId: "main", metadata: { createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z", version: 1 },
} as unknown as Recipe

describe("cifras de los PDF de receta (docs/429)", () => {
  it("la copia administrativa conserva todas las cifras", () => {
    const out = generateRecipePDF(recipe, { type: "administrative" } as never).output()
    for (const n of ["100.00", "380.00", "49.57", "19.00", "211.43", "845.74", "1,520.00", "400.00", "360.00", "30.26%", "90.0%", "10.0%"]) {
      expect(out, `falta ${n}`).toContain(n)
    }
  })
  it("la subreceta no muestra precio ni ganancia", () => {
    const out = generateRecipePDF({ ...recipe, isSubRecipe: true } as Recipe, { type: "administrative" } as never).output()
    expect(out).toContain("400.00")
    expect(out).not.toContain("380.00")
    expect(out).not.toContain("1,520.00")
  })
  it("la copia de cocina no lleva dinero", () => {
    const out = generateRecipePDF(recipe, { type: "employee" } as never).output()
    expect(out).toContain("720 gramos")
    for (const n of ["380.00", "400.00", "360.00", "100.00"]) expect(out).not.toContain(n)
  })
  it("la copia de cocina escalada por pax no muestra costos ni precios", () => {
    const scaled = {...recipe, yieldAmount:6, servings:6, totalCost:600, ingredients:recipe.ingredients.map(line => ({...line, quantity:line.quantity*1.5, extension:(line.extension||0)*1.5}))}
    const out = generateRecipePDF(scaled, {type:"employee", previewBaseYield:4}).output()
    expect(out).toContain("Multiplicador por pax:")
    expect(out).toContain("1.5")
    expect(out).toContain("1080 gramos")
    for (const n of ["380.00","600.00","540.00","60.00","100.00"]) expect(out).not.toContain(n)
  })

})
