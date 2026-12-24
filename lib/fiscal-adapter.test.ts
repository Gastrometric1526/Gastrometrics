import { describe, expect, it } from "vitest"
import { commercialRecordsCsv, fiscalAdapter, prepareExternalReference } from "./fiscal-adapter"
import { FISCAL_COUNTRIES } from "./fiscal-countries"
import translations from "@/lib/i18n/all-translations"
import type { Invoice } from "@/types/invoice"

const invoice: Invoice = {
  id: "invoice-1", number: '0001', status: "issued", issueDate: "2026-12-24",
  clientName: "PRIVATE CUSTOMER", clientEmail: "private@example.invalid", clientTaxId: "PRIVATE TAX ID",
  items: [], taxPercent: 0, subtotal: 100, taxAmount: 25, total: 125,
  metadata: { createdAt: "", updatedAt: "", version: 1 },
}
describe("manual fiscal bridge", () => {
  it("all supported countries and unknowns stay non-certified", () => {
    for (const country of [...Object.keys(FISCAL_COUNTRIES), "FR", "__proto__", undefined]) {
      const adapter = fiscalAdapter(country)
      expect(adapter.mode).toBe("manual_external_reference")
      expect(adapter.certified).toBe(false)
    }
    expect(fiscalAdapter("__proto__").market).toBeNull()
  })
  it("requires a real date and non-empty reference; does not invent format validation", () => {
    expect(prepareExternalReference("DK", { status: "issued", reference: " " , date: "2026-12-24" })).toBeNull()
    expect(prepareExternalReference("DK", { status: "issued", reference: "DK ref", date: "2026-02-31" })).toBeNull()
    expect(prepareExternalReference("DK", { status: "issued", reference: "DK ref", date: "2024-02-29" })).toEqual({ status: "issued", reference: "DK ref", date: "2024-02-29" })
    expect(prepareExternalReference("DK", { status: "validated", reference: "DK ref", date: "2026-12-24" })).toBeNull()
    expect(prepareExternalReference("CO", { status: "validated", reference: " external-123 ", date: "2026-12-24" })).toMatchObject({ reference: "external-123", status: "validated" })
  })
  it("exports stored amounts, credits and non-posted rows explicitly; no PII or formulas", () => {
    const csv = commercialRecordsCsv([
      invoice,
      { ...invoice, id: "credit-1", number: 'CN "2"', kind: "credit", correctsNumber: "0001", total: 25, taxAmount: 5, fiscal: { status: "issued", reference: "=WEBSERVICE(\"x\")", date: "2026-12-24" } },
      { ...invoice, id: "void", status: "void" },
      { ...invoice, id: "draft", status: "draft" },
    ], "DK")
    expect(csv).toContain('"invoice-1","0001","2026-12-24","issued","invoice","",100.00,25.00,125.00,125.00')
    expect(csv).toContain('"credit-1","CN ""2""","2026-12-24","issued","credit","0001",20.00,5.00,25.00,-25.00')
    expect(csv).toContain('"void","0001","2026-12-24","void","invoice","",100.00,25.00,125.00,0.00')
    expect(csv).toContain('"draft","0001","2026-12-24","draft","invoice","",100.00,25.00,125.00,0.00')
    expect(csv).toContain('"\'=WEBSERVICE(""x"")"')
    expect(csv).not.toContain("PRIVATE")
    expect(csv).not.toContain("private@example")
    expect(csv).toContain('"commercial_non_fiscal"')
    expect(csv).not.toContain("currency") // no assumption about historical currency
  })
  it("UI strings exist in all six languages", () => {
    for (const lang of Object.keys(translations) as (keyof typeof translations)[]) {
      for (const key of ["fiscal_export_csv", "fiscal_export_csv_desc", "fiscal_manual_status"]) expect((translations[lang] as Record<string, string>)[key]).toBeTruthy()
    }
  })
})
