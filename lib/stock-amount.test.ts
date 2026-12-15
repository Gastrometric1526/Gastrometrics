import { describe, expect, it } from "vitest"
import { formatStockAmount } from "./stock-amount"

describe("cantidad de inventario con su unidad (docs/423)", () => {
  it("redondea sin decimales de más y pasa a kg o L desde 1000", () => {
    expect(formatStockAmount(1000.0000001, "gramos", "es")).toBe("1 kg")
    expect(formatStockAmount(2500, "gramos", "es")).toBe("2.5 kg")
    expect(formatStockAmount(750, "mililitros", "es")).toBe("750 ml")
    expect(formatStockAmount(1500, "mililitros", "es")).toBe("1.5 L")
    expect(formatStockAmount(2.456, "kilogramos", "es")).toBe("2.46 kg")
    expect(formatStockAmount(-0.4, "kilogramos", "es")).toBe("-0.4 kg")
  })
  it("las piezas con su nombre en el idioma", () => {
    expect(formatStockAmount(12, "unidad", "es")).toMatch(/^12 /)
  })
})
