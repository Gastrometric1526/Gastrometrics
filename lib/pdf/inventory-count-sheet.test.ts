import { describe, expect, it, vi } from "vitest"
import { toDataURL } from "qrcode"
import { v4 as uuid } from "uuid"
import { countSheetProducts, countSheetRows, buildInventoryCountSheet, downloadInventoryCountSheet } from "./inventory-count-sheet"
import type { Ingredient } from "@/types/ingredient"
import { recordPdfExport } from "./track-export"
import { loadLanguage } from "@/lib/i18n/translations"

vi.mock("./pdf-branding", () => ({ pdfHeaderName: () => "Test restaurant", pdfFooterPrefix: () => "GastroMetrics | " }))
vi.mock("./pdf-colors", () => ({ pdfColors: () => ({ ink: [45, 80, 90], tint: [210, 230, 240] }) }))
vi.mock("./track-export", () => ({ recordPdfExport: vi.fn() }))

const ing = (id: string, category = "BEBIDAS") => ({ id, name: `Bottle ${id}`, category, unit: "mililitros", presentation: "Botella", originalNetContent: 500, pricing: { netContent: 400, purchasePrice: 98765.4321 }, supplier: "SECRET_SUPPLIER" } as unknown as Ingredient)
const stations = [{ id: "bar", name: "Bar", classifications: [], productIds: ["1", "1", "2"] }, { id: "kitchen", name: "Kitchen", classifications: [], productIds: ["1"] }]

describe("printable inventory count sheet", () => {
  it("one row per global stock ID, scope intersects categories and stations", () => {
    const list = [ing("1"), ing("2", "FRUTA"), ing("3"), ing("1")]
    expect(countSheetProducts(list, stations, "bar", "BEBIDAS").map(i => i.id)).toEqual(["1"])
    expect(countSheetProducts(list, stations, "", "")).toHaveLength(3)
    expect(countSheetProducts(list, stations, "none", "").map(i => i.id)).toEqual(["3"])
    expect(countSheetProducts(list, stations, "missing", "")).toEqual([])
  })
  it("explicit presentation amount unit uses physical package content, otherwise base; no costs or supplier", async () => {
    await loadLanguage("en")
    const noPack = { ...ing("2"), presentation: undefined }
    const rows = countSheetRows([ing("1"), noPack], "en", "pack")
    expect(rows[0].pack).toContain("500 ml")
    expect(rows[0].countUnit).not.toEqual(rows[0].unit)
    expect(rows[1].countUnit).toEqual(rows[1].unit)
    expect(countSheetRows([ing("1")], "en", "base")[0].countUnit).toEqual(rows[0].unit)
    expect(JSON.stringify(rows)).not.toMatch(/98765|SECRET_SUPPLIER|purchasePrice|currentStock/)
  })
  it("creates multi-page A4 PDF, repeats headings, prints stable IDs and unique sheet filename, blank quantities", async () => {
    await loadLanguage("en")
    const rows = countSheetRows(Array.from({ length: 42 }, () => ing(uuid())), "en", "pack")
    const date = new Date("2026-12-24T12:00:00Z")
    const { doc, filename } = buildInventoryCountSheet({ rows, language: "en", scope: "Bar", date, id: "test-sheet-id" })
    expect(doc.getNumberOfPages()).toBeGreaterThan(1)
    expect(Math.round(doc.internal.pageSize.getWidth())).toBe(210)
    expect(Math.round(doc.internal.pageSize.getHeight())).toBe(297)
    const pdf = doc.output()
    expect(pdf.match(/Actual quantity/g)?.length).toBe(doc.getNumberOfPages())
    expect(pdf.match(/test-sheet-id/g)?.length).toBe(doc.getNumberOfPages())
    expect(pdf).not.toMatch(/98765\.4321|SECRET_SUPPLIER/)
    expect(filename).toContain("2026-12-24_test_sheet_id")
    expect(buildInventoryCountSheet({ rows, language: "en", scope: "Bar", date }).filename).not.toEqual(buildInventoryCountSheet({ rows, language: "en", scope: "Bar", date }).filename)
    expect(() => buildInventoryCountSheet({ rows: [rows[0], rows[0]], language: "en", scope: "Bar" })).toThrow(/Duplicate/)
  })
  it("embeds QR and stable row codes without revealing ID lists", async () => {
    await loadLanguage("en")
    const rows = countSheetRows(Array.from({ length: 42 }, (_,idx) => ({...ing("private-product-"+idx),name:"Bottle "+idx})), "en", "pack")
    const qrDataUrl = await toDataURL("GMCOUNT:12345678-1234-1234-1234-123456789abc", { errorCorrectionLevel:"M", width:300, margin:2 })
    const {doc} = buildInventoryCountSheet({rows,language:"en",scope:"Tasting menu / Bar",id:"12345678-1234-1234-1234-123456789abc",qrDataUrl})
    const pdf = doc.output()
    expect(pdf).toContain("R00001")
    expect(pdf).toContain("R00042")
    expect(pdf).not.toContain("private-product-0)")
    expect(doc.getNumberOfPages()).toBeGreaterThan(1)
    if(process.env.GM_COUNT_SHEET_PREVIEW) {
      const fs=await import("node:fs/promises")
      await fs.writeFile(process.env.GM_COUNT_SHEET_PREVIEW,new Uint8Array(doc.output("arraybuffer")))
    }
  })
  it("rechecks before save and aborts if the account changed while building", async () => {
    const stillAllowed = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    await expect(downloadInventoryCountSheet({ rows: countSheetRows([ing("1")], "en"), language: "en", scope: "Bar" }, stillAllowed)).rejects.toThrow(/scope changed/)
    expect(stillAllowed).toHaveBeenCalledTimes(2)
    expect(recordPdfExport).not.toHaveBeenCalled()
  })

})
