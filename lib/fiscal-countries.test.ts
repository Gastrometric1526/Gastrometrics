import { describe, expect, it } from "vitest"
import { FISCAL_COUNTRIES, fiscalCountry, fiscalLevel, missingIssuerData } from "./fiscal-countries"
import translations from "@/lib/i18n/all-translations"

describe("países de facturación (docs/449)", () => {
  it("cada país y cada cambio tiene su texto en los 6 idiomas", () => {
    for (const lang of Object.keys(translations) as (keyof typeof translations)[])
      for (const [code, c] of Object.entries(FISCAL_COUNTRIES)) {
        const texts = translations[lang] as Record<string, string>
        expect(texts[`fiscal_rule_${code}`], `${lang} ${code}`).toBeTruthy()
        c.changes?.forEach((from, i) => {
          expect(from).toMatch(/^\d{4}-\d{2}-\d{2}$/)
          expect(texts[`fiscal_change_${code}_${i}`], `${lang} ${code} ${i}`).toBeTruthy()
        })
      }
  })
  it("ningún país se presenta como cumplido", () => {
    expect([fiscalLevel(true), fiscalLevel(false), fiscalLevel(undefined)]).toEqual(["settings", "record", "record"])
    expect(fiscalCountry("FR")).toBeNull()
  })
  it("dice qué dato del negocio falta", () => {
    expect(missingIssuerData({ legalName: "Café", taxId: " " })).toEqual(["taxId", "address"])
  })
})
