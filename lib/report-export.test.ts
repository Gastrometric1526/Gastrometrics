import { describe, expect, it } from "vitest"
import { allowedReportOptions, buildReportTables, presetReportRange, reportSalesInRange, validReportRange, type ReportData } from "./report-export"
import { aggregateSalesByPeriod, periodsTotals } from "./sales-analytics"
import { formatCurrency } from "./currency"
import { memberHasPart, partsToStore } from "./team-parts"
import type { TranslationKey } from "./i18n/translations"
import type { SalesImport, SalesImportLine } from "@/types/sales-import"

const t = (key: TranslationKey) => key
const line = (id: string, date: string | null, revenue: number, recipeId: string | null = "r1"): SalesImportLine =>
  ({ id, rawDishName: id, date, revenue, theoreticalCost: recipeId ? 5 : 0, quantity: 1, unitPrice: revenue, recipeId })
const imp = (lines: SalesImportLine[]): SalesImport => ({
  id: "one", businessId: "main", fileName: "pos.xlsx", importedAt: "2026-12-30", periodStart: "2026-12-18", periodEnd: "2026-12-30",
  totalRevenue: 0, totalTheoreticalCost: 0, lineCount: lines.length, lines, unmatchedDishNames: [],
})
const blank: ReportData = { recipes: [], sellables: [], ingredients: [], menus: [], inventory: [], inventoryHistory: [], orders: [], changes: [], sales: [], stations: { stations: [] }, staff: { staff: [], shifts: [] }, valuationMethod: "last_purchase" }
const range = { from: "2026-12-20", to: "2026-12-24" }

describe("custom report selection, scopes and dates", () => {
  it("uses inclusive local calendar dates for weekly, monthly and annual presets", () => {
    expect(presetReportRange("week", "2027-01-03")).toEqual({ from: "2026-12-28", to: "2027-01-03" })
    expect(presetReportRange("month", "2027-02-13")).toEqual({ from: "2027-02-01", to: "2027-02-13" })
    expect(presetReportRange("year", "2027-02-13")).toEqual({ from: "2027-01-01", to: "2027-02-13" })
    expect(validReportRange({ from: "2026-02-30", to: "2026-03-01" })).toBe(false)
    expect(validReportRange({ from: range.to, to: range.from })).toBe(false)
    expect(validReportRange(range)).toBe(true)
  })
  it("filters each line, not an overlapping week/month bucket; older imports use established batch date", () => {
    const sales = imp([line("before", "2026-12-19", 100), line("first", range.from, 20), line("last", range.to, 30), line("after", "2026-12-25", 200), line("legacy", null, 300)])
    expect(reportSalesInRange([sales], range).flatMap((i) => i.lines.map((l) => l.id))).toEqual(["first","last"])
    expect(reportSalesInRange([sales], { from: "2026-12-18", to: "2026-12-18" })[0].lines.map((l) => l.id)).toEqual(["legacy"])
    expect(sales.lines).toHaveLength(5)
  })
  it("produces only selected tables, correctly scoped to dates and clipped grouping bounds", () => {
    const sales = [imp([line("before", "2026-12-19", 100), line("first", range.from, 20), line("last", range.to, 30), line("after", "2026-12-25", 200)])]
    const rows = buildReportTables({ ...blank, sales }, ["sales"], range, "month", t)
    expect(rows).toHaveLength(1)
    expect(rows[0].rows[0][0]).toBe("20/12/2026 – 24/12/2026")
    const expected = periodsTotals(aggregateSalesByPeriod(reportSalesInRange(sales, range), [], [], "month"))
    expect(rows[0].rows[1][1]).toBe(formatCurrency(expected.revenue))
    expect(expected.revenue).toBe(50)
  })
  it("does not present a current inventory snapshot as historical and never includes deselected data", () => {
    const tables = buildReportTables(blank, ["inventory", "sales"], range, "day", t, "2026-12-31")
    expect(tables.map((tb) => tb.title)).toEqual(["equipo_pdf_kind_inventory", "report_chart_sales_detail · sales_history_gran_day"])
    expect(tables[0].note).toContain("report_export_current · 31/12/2026")
    expect(tables[1].note).toContain("20/12/2026 – 24/12/2026")
    expect(tables[1].rows).toEqual([])
    expect(buildReportTables(blank, [], range, "day", t)).toEqual([])
  })
  it("unknown costs are not printed as zero or 100% margin", () => {
    const data = { ...blank, sales: [imp([line("unknown", range.from, 100, null)])] }
    const tables = buildReportTables(data, ["sales", "dishes"], range, "day", t)
    expect(tables[0].rows[0].slice(3)).toEqual(["—","—"])
    expect(tables[1].rows[0].slice(3)).toEqual(["—","—"])
  })
  it("does not offer financial, cash, or staff sections without their permissions", () => {
    const basic = allowedReportOptions({ finance: false, cash: true, staff: false }).map((o) => o.id)
    expect(basic).not.toContain("sales")
    expect(basic).not.toContain("finance")
    expect(basic).not.toContain("cash")
    expect(basic).not.toContain("staff")
    expect(allowedReportOptions({ finance: true, cash: false, staff: true }).map((o) => o.id)).not.toContain("cash")
    expect(memberHasPart(partsToStore(["stats_panorama"], ["pdf.sales_history"]), "pdf.reports")).toBe(false)
    expect(memberHasPart(partsToStore(["stats_panorama"], ["pdf.reports"]), "pdf.reports")).toBe(true)
  })
})

describe("confirmed receipts in customizable PDF data",()=>{
  it("includes standalone confirmed value, not duplicate summaries",()=>{
    const data:ReportData={...blank,currency:"USD",confirmedReceipts:[{id:"r",order_id:null,currency:"USD",confirmed_at:"2026-12-21T12:00:00Z",stock_applied:true,tax_to_cost:.5,lines:[{ingredientId:"i",unit:"kg",quantity:2,unitCost:10,taxRate:.2}]}]}
    const tables=buildReportTables(data,["purchases","finance"],range,"day",t)
    const receiptTables=tables.filter(x=>x.title==="receipt_finance_title")
    expect(receiptTables).toHaveLength(1)
    expect(receiptTables[0].rows).toContainEqual(["receipt_finance_gross_label",formatCurrency(22)])
    expect(receiptTables[0].rows).toContainEqual(["receipt_finance_net_label",formatCurrency(22)])
  })
  it("omits net totals when receipt prices are missing or ledger unavailable",()=>{
    const data:ReportData={...blank,currency:"USD",confirmedReceipts:[{id:"r",order_id:null,currency:null,confirmed_at:"2026-12-21T12:00:00Z",stock_applied:true,lines:[{ingredientId:"i",unit:"kg",quantity:2,unitCost:null}]}]}
    for(const d of [data,{...data,confirmedReceipts:null}]){
      const table=buildReportTables(d,["purchases"],range,"day",t).find(x=>x.title==="receipt_finance_title")!
      expect(table.rows).toContainEqual(["receipt_finance_gross_label","—"])
      expect(table.rows.some(r=>r[0]==="receipt_finance_net_label")).toBe(false)
      expect(table.note).toContain("receipt_finance_incomplete")
    }
  })
})
