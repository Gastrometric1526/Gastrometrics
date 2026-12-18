import { describe, expect, it } from "vitest"
import { valueByCategory } from "./inventory-valuation"

describe("valor del inventario por categoría con el método del negocio (docs/428)", () => {
  const items = [
    { id: "a", category: "Carnes" },
    { id: "b", category: "Carnes" },
    { id: "c", category: "" },
    { id: "d", category: "Lácteos" },
  ]
  const lines = [
    { id: "a", value: { last_purchase: 10, weighted_average: 8, replacement: 12 } },
    { id: "b", value: { last_purchase: 5, weighted_average: 5, replacement: 5 } },
    { id: "c", value: { last_purchase: 3, weighted_average: 3, replacement: 3 } },
    { id: "d", value: { last_purchase: 0, weighted_average: 0, replacement: 0 } },
  ]
  it("suma por categoría con el método elegido, de mayor a menor, sin las que valen 0", () => {
    expect(valueByCategory(items, lines, "weighted_average")).toEqual([
      ["Carnes", 13],
      ["Sin categoría", 3],
    ])
    expect(valueByCategory(items, lines, "replacement")[0]).toEqual(["Carnes", 17])
  })
})
