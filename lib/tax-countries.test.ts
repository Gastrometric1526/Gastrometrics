import { describe, expect, it } from "vitest"
import { hasTaxSuggestion, suggestedTaxProfile } from "./tax-countries"
import { normalizeTaxProfile, taxSpecFor } from "./tax"
import type { Recipe } from "@/types/recipe"

const name = (k: string) => k
const dish = (classification: string) => ({ id: "r", name: "x", classification, unitPrice: 100, pricingMethod: "six_rubros" }) as unknown as Recipe
const rateOf = (country: string, classification: string) =>
  taxSpecFor({ recipe: dish(classification) }, [], suggestedTaxProfile(country, name, "2026-12-19"), "2026-12-19").parts[0].percent

describe("tasas sugeridas por país (docs/435)", () => {
  it("Honduras: comida 15 %, cerveza 18 %, café 15 %", () => {
    expect(rateOf("HN", "Entradas")).toBe(15)
    expect(rateOf("HN", "Barra - Cervezas (Bar)")).toBe(18)
    expect(rateOf("HN", "Barra - Café y té (Caféterie)")).toBe(15)
  })
  it("Alemania: comida 7 %, toda bebida 19 %", () => {
    expect(rateOf("DE", "Entradas")).toBe(7)
    expect(rateOf("DE", "Barra - Café y té (Caféterie)")).toBe(19)
  })
  it("Estados Unidos no se sugiere y el impuesto se suma aparte", () => {
    expect(hasTaxSuggestion("US")).toBe(false)
    expect(suggestedTaxProfile("US", name, "2026-12-19").pricesIncludeTax).toBe(false)
  })
  it("toda sugerencia se guarda y se lee igual", () => {
    for (const c of ["HN", "MX", "CO", "ES", "DK", "SE", "DE", "US"]) {
      const p = suggestedTaxProfile(c, name, "2026-12-19")
      expect(normalizeTaxProfile(JSON.parse(JSON.stringify(p)))).toEqual(p)
    }
  })
})
