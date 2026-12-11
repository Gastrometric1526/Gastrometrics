import { describe, it, expect } from "vitest"
import { menuMarginSummary } from "./menu-cost"
import type { Menu } from "@/lib/types/menus"
import type { Recipe } from "@/types/recipe"

// docs/386: el PDF interno del menú calculaba (precio − costo) ÷ precio y sumaba todas las
// opciones de un paso «elige uno». Debe dar el margen de la Ficha y el peso de menuItemShares.
describe("menuMarginSummary", () => {
  const pizza = { id: "pz", name: "Pizza", pricingMethod: "food_cost", isv: 15, salesCommissionPercent: 10, yieldAmount: 1, costPerServing: 35, unitPrice: 115 } as unknown as Recipe
  const sopa = { id: "sp", name: "Sopa", pricingMethod: "six_rubros", yieldAmount: 1, costPerServing: 20, unitPrice: 50 } as unknown as Recipe
  const flan = { id: "fl", name: "Flan", pricingMethod: "six_rubros", yieldAmount: 1, costPerServing: 10, unitPrice: 40 } as unknown as Recipe
  const menu = {
    id: "m",
    name: "Menú",
    steps: [{ id: "s1", name: "Plato", order: 1 }, { id: "s2", name: "Postre", order: 2, choice: "one" }],
    items: [
      { id: "a", recipeId: "pz", stepId: "s1", enabled: true },
      { id: "b", recipeId: "sp", stepId: "s2", enabled: true },
      { id: "c", recipeId: "fl", stepId: "s2", enabled: true },
    ],
  } as unknown as Menu

  it("cada plato con el margen de la Ficha (sin ISV, menos comisión)", () => {
    const s = menuMarginSummary(menu, [pizza, sopa, flan])
    const p = s.items.find((i) => i.recipeId === "pz")!
    // A mano: neto 100, comisión 11.50, margen 53.50 → 53.50 %.
    expect(p.margin).toBeCloseTo(53.5, 9)
    expect(p.marginPercent).toBeCloseTo(53.5, 9)
  })

  it("los totales pesan «elige uno» como la mitad de cada opción", () => {
    const s = menuMarginSummary(menu, [pizza, sopa, flan])
    // A mano: costo 35 + (20 + 10) ÷ 2 = 50; precio 115 + (50 + 40) ÷ 2 = 160;
    // neto 100 + 45 = 145; margen 53.50 + (30 + 30) ÷ 2 = 83.50 → 83.50 ÷ 145 = 57.586 %.
    expect(s.cost).toBeCloseTo(50, 9)
    expect(s.price).toBeCloseTo(160, 9)
    expect(s.marginPercent).toBeCloseTo(57.586, 3)
  })
})
