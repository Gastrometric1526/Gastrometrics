import { describe, expect, it } from "vitest"
import { estimateRecalcTime } from "./time-estimate"

// Casos calculados a mano (docs/372): 40 recetas, 1 de cada 4 usa el insumo → 10 fichas;
// 8 cambios al mes × 10 fichas × 6 min = 480 min = 8 h.
describe("estimateRecalcTime", () => {
  it("40 recetas, 8 cambios al mes y 6 min por ficha son 10 fichas y 8 h al mes", () => {
    const r = estimateRecalcTime({ recipes: 40, priceChangesPerMonth: 8, minutesPerSheet: 6 })
    expect(r.sheetsPerChange).toBe(10)
    expect(r.hoursPerMonth).toBe(8)
    expect(r.valuePerMonth).toBeNull()
  })

  it("con el valor de la hora (120) da 960 al mes", () => {
    const r = estimateRecalcTime({ recipes: 40, priceChangesPerMonth: 8, minutesPerSheet: 6, hourlyValue: 120 })
    expect(r.valuePerMonth).toBe(960)
  })

  it("sin recetas no hay tiempo", () => {
    const r = estimateRecalcTime({ recipes: 0, priceChangesPerMonth: 8, minutesPerSheet: 6 })
    expect(r.sheetsPerChange).toBe(0)
    expect(r.hoursPerMonth).toBe(0)
  })

  it("negativos y valores que no son números cuentan como 0", () => {
    expect(estimateRecalcTime({ recipes: -5, priceChangesPerMonth: 8, minutesPerSheet: 6 }).hoursPerMonth).toBe(0)
    expect(estimateRecalcTime({ recipes: Number.NaN, priceChangesPerMonth: 8, minutesPerSheet: 6 }).hoursPerMonth).toBe(0)
    expect(estimateRecalcTime({ recipes: 40, priceChangesPerMonth: 8, minutesPerSheet: 6, hourlyValue: -3 }).valuePerMonth).toBeNull()
  })

  it("una sola receta cuenta como una ficha", () => {
    expect(estimateRecalcTime({ recipes: 1, priceChangesPerMonth: 1, minutesPerSheet: 60 }).sheetsPerChange).toBe(1)
  })

  it("usa los topes: 2000 recetas, 500 cambios y 120 minutos", () => {
    const r = estimateRecalcTime({ recipes: 1e9, priceChangesPerMonth: 1e9, minutesPerSheet: 1e9 })
    expect(r.sheetsPerChange).toBe(500)
    expect(r.hoursPerMonth).toBe(500000) // 500 × 500 × 120 ÷ 60
  })

  it("el valor de la hora tiene tope (nunca infinito)", () => {
    const r = estimateRecalcTime({ recipes: 40, priceChangesPerMonth: 8, minutesPerSheet: 6, hourlyValue: 1e306 })
    expect(Number.isFinite(r.valuePerMonth)).toBe(true)
    expect(r.valuePerMonth).toBe(8 * 100000)
  })

  it("la parte de recetas por insumo se puede cambiar", () => {
    expect(estimateRecalcTime({ recipes: 40, priceChangesPerMonth: 1, minutesPerSheet: 6, shareOfRecipesPerIngredient: 0.5 }).sheetsPerChange).toBe(20)
  })
})
