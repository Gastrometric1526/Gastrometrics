import { describe, expect, it } from "vitest"
import { ANNUAL_MONTHS_CHARGED, annualSavingsCents, intervalOfPrice, parseInterval, periodChargeCents } from "./billing-interval"

// docs/457: cobro anual con dos meses gratis (decisión del dueño).
describe("cobro anual", () => {
  it("el año cuesta 10 meses: $150, $350, $700 y $1200", () => {
    expect(ANNUAL_MONTHS_CHARGED).toBe(10)
    expect(periodChargeCents(1500, "year")).toBe(15000)
    expect(periodChargeCents(3500, "year")).toBe(35000)
    expect(periodChargeCents(7000, "year")).toBe(70000)
    expect(periodChargeCents(12000, "year")).toBe(120000)
    expect(periodChargeCents(3500, "month")).toBe(3500)
  })
  it("el ahorro es de dos meses (16.67 %)", () => {
    expect(annualSavingsCents(3500)).toBe(7000)
    expect(annualSavingsCents(3500) / (3500 * 12)).toBeCloseTo(0.1667, 4)
  })
  it("solo «year» es anual; cualquier otra cosa es mensual", () => {
    expect(parseInterval("year")).toBe("year")
    expect(parseInterval("month")).toBe("month")
    expect(parseInterval(undefined)).toBe("month")
    expect(parseInterval("week")).toBe("month")
    expect(intervalOfPrice({ interval: "year" })).toBe("year")
    expect(intervalOfPrice(null)).toBe("month")
  })
})
