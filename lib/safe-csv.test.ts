import { describe, expect, it } from "vitest"
import { rowsToCsv, spreadsheetSafeText } from "./safe-csv"
describe("shared spreadsheet CSV", () => {
  it("keeps numbers numeric and prevents formula-like string values after whitespace or control characters", () => {
    expect(rowsToCsv([{ name: " =SUM(1)", fake: "\t@SUM(2)", quantity: -5 }])).toBe("\ufeffname,fake,quantity\r\n' =SUM(1),'\t@SUM(2),-5")
    for (const v of ["\n-1", "\rhello", "  +7", "\u0001=1", "@test"]) expect(spreadsheetSafeText(v)).toBe("'" + v)
    expect(spreadsheetSafeText("Aceite de oliva")).toBe("Aceite de oliva")
  })
  it("keeps commas, quotes and multiline text in one cell and row", () => {
    expect(rowsToCsv([{ name: 'Aceite, "extra"', supplier: "Norte\nDistribución", price: 12.5 }])).toBe('\ufeffname,supplier,price\r\n"Aceite, ""extra""","Norte\nDistribución",12.5')
  })
  it("handles absent fields and an empty catalog without throwing", () => {
    expect(rowsToCsv([])).toBe("\ufeff")
    expect(rowsToCsv([{ x: "a" }, { y: null }])).toBe("\ufeffx,y\r\na,\r\n,")
  })
})
