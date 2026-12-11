import { describe, it, expect } from "vitest"
import { splitSalesByArea } from "./bar-analytics"
import type { DishPerformance } from "./sales-analytics"
import type { Recipe } from "@/types/recipe"

// docs/386: el % de costo de cocina contaba la venta sin receta (costo 0) y bajaba de 37.10 a 33.81.
describe("cocina vs. barra", () => {
  it("el % teórico usa solo la venta con receta; la venta neta del área incluye todo", () => {
    const recipes = [{ id: "pz", classification: "Línea caliente" } as unknown as Recipe]
    const dishes = [
      { recipeId: "pz", name: "Pizza", linked: true, revenue: 115, tax: 15, theoreticalCost: 37.1, quantitySold: 1 },
      { recipeId: null, name: "Agua", linked: false, revenue: 20, tax: 0, theoreticalCost: 0, quantitySold: 1 },
    ] as unknown as DishPerformance[]
    const s = splitSalesByArea(dishes, recipes)
    // A mano: 37.10 ÷ 100 (venta neta con receta) = 37.10 %.
    expect(s.kitchen.costPercent).toBeCloseTo(37.1, 9)
    // Venta neta del área (para el % real): 100 + 20 = 120.
    expect(s.kitchen.netRevenue).toBeCloseTo(120, 9)
  })
})
