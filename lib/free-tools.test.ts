import { describe, expect, it } from "vitest"
import { FREE_TOOLS, cateringQuote, convertAmount, plainNumber, recipeSalePrice, scaleQuantity, wasteResult } from "./free-tools"

describe("herramientas gratis: resultados calculados a mano (docs/452)", () => {
  it("precio de venta: 240 ÷ 8 = 30 por porción; 30 ÷ 30 % = 100", () => {
    expect(recipeSalePrice({ recipeCost: 240, portions: 8, targetPercent: 30, currencyCode: "HNL" })).toMatchObject({ unitCost: 30, price: 100, left: 70 })
  })
  it("precio de venta: redondea hacia arriba al escalón de la moneda", () => {
    // 10 ÷ 4 = 2.50; ÷ 0.30 = 8.333… → 8.50 en USD.
    expect(recipeSalePrice({ recipeCost: 10, portions: 4, targetPercent: 30, currencyCode: "USD" })?.price).toBe(8.5)
    expect(recipeSalePrice({ recipeCost: 0, portions: 4, targetPercent: 30, currencyCode: "USD" })).toBeNull()
  })
  it("escalar: de 4 a 10 personas", () => {
    expect(scaleQuantity(500, "gramos", 4, 10)).toBe(1250)
    // 3 huevos × 2.5 = 7.5 → 8 enteros.
    expect(scaleQuantity(3, "unidad", 4, 10)).toBe(8)
    expect(scaleQuantity(500, "gramos", 0, 10)).toBeNull()
  })
  it("convertir: 1 lb = 0.4536 kg; 1 kg = 1 L", () => {
    expect(convertAmount(1, "libras", "kilogramos")).toBeCloseTo(0.4536, 4)
    expect(convertAmount(2, "kilogramos", "litros")).toBe(2)
    expect(plainNumber(1.5)).toBe("1.5")
  })
  it("merma: 5 kg por 300 que quedan en 4 kg: 20 % y 75 por kg, no 60", () => {
    expect(wasteResult({ bought: 5, usable: 4, paid: 300 })).toEqual({ error: null, percent: 20, realCost: 75, apparentCost: 60 })
    expect(wasteResult({ bought: 4, usable: 5, paid: 300 })?.error).toBe("usable_over_bought")
  })
  it("catering: 50 personas × 100 + 2000 + 1000 = 8000; con 20 % de ganancia, 200 por persona", () => {
    expect(cateringQuote({ people: 50, foodPerPerson: 100, staff: 2000, other: 1000, marginPercent: 20, currencyCode: "HNL" })).toEqual({
      cost: 8000,
      perPerson: 200,
      total: 10000,
      profit: 2000,
      profitPercent: 20,
    })
    expect(cateringQuote({ people: 0, foodPerPerson: 100, staff: 0, other: 0, marginPercent: 20, currencyCode: "HNL" })).toBeNull()
  })
  it("cada herramienta tiene dirección única y las de /herramientas, sus textos para buscadores", () => {
    expect(new Set(FREE_TOOLS.map((x) => x.href)).size).toBe(FREE_TOOLS.length)
    for (const tool of FREE_TOOLS.filter((x) => x.slug)) {
      expect(tool.href).toBe(`/herramientas/${tool.slug}`)
      expect(tool.metaDescription.length).toBeGreaterThan(50)
    }
  })
})
