import { describe, expect, it } from "vitest"
import { displayStockStatus, estimatedStock, needsRestock } from "./inventory-status"

describe("estado de cada producto en Inventario (docs/423)", () => {
  it("sin conteo es «Sin contar», nunca «Disponible»", () => {
    expect(displayStockStatus(null, 5)).toBe("uncounted")
    expect(displayStockStatus(undefined, 5, undefined)).toBe("uncounted")
  })
  it("0 contado o estimado es «Agotado»", () => {
    expect(displayStockStatus(0, 5)).toBe("out")
    expect(displayStockStatus(8, 5, 0)).toBe("out")
    expect(displayStockStatus(8, 5, -2)).toBe("out")
    expect(displayStockStatus(0, 0)).toBe("out")
  })
  it("en o bajo el mínimo es «Reponer»; hasta el doble, «Stock bajo»; si no, «Disponible»", () => {
    expect(displayStockStatus(5, 5)).toBe("reorder")
    expect(displayStockStatus(8, 5)).toBe("low")
    expect(displayStockStatus(11, 5)).toBe("ok")
  })
  it("usa el stock estimado cuando lo hay", () => {
    expect(displayStockStatus(20, 5, 4)).toBe("reorder")
    expect(estimatedStock(20, 4)).toBe(4)
    expect(estimatedStock(20, undefined)).toBe(20)
    expect(estimatedStock(null, undefined)).toBeNull()
  })
  it("para reponer = reponer o agotado", () => {
    expect(needsRestock("reorder")).toBe(true)
    expect(needsRestock("out")).toBe(true)
    expect(needsRestock("low")).toBe(false)
    expect(needsRestock("uncounted")).toBe(false)
  })
})
