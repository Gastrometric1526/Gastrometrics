import { afterEach, describe, expect, it } from "vitest"
import { readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { generateReportPDF } from "./report-pdf-generator"
import { __setCjkFontBinaryForTests, setPdfCjkMode } from "./pdf-cjk-font"
import { setCurrentPlanSlug } from "@/lib/plan-access"
import { setMainPdfBranding, setPdfBrandingPlanReady } from "./pdf-branding"
import type { ReportTable } from "@/lib/report-export"

const options = {
  businessId: "main",
  businessName: "COCINA DEMO - nombre largo " + "Restaurante de ejemplo ".repeat(5),
  title: "Reporte de negocio personalizado",
  rangeLabel: "01/12/2026 – 21/12/2026",
  emptyLabel: "Sin datos en el período",
  currency: "Moneda: USD",
  selectionLabel: "Secciones elegidas",
}
const sales: ReportTable = {
  title: "Ventas semanales",
  columns: ["Período", "Ingresos", "Vendidos", "Costos", "Margen"],
  rows: [["01/12 – 07/12", "$3,600.00", "64", "$1,200", "67%"], ["08/12 – 14/12", "$4,150.00", "85", "$1,400", "68%"], ["15/12 – 21/12", "$4,700.00", "68", "$1,520", "68%"]],
  note: "Costos y margen solo de ventas con costo conocido.",
  highlights: [{ label: "Ventas netas", value: "$12,450.00" }, { label: "Costo teórico", value: "$4,120.00" }, { label: "Comisiones", value: "$310.00" }, { label: "Margen de contribución", value: "$8,020.00" }],
  chart: [{ label: "1–7 dic.", amount: 3600, display: "$3,600" }, { label: "8–14 dic.", amount: 4150, display: "$4,150" }, { label: "15–21 dic.", amount: 4700, display: "$4,700" }],
}
const dishes: ReportTable = {
  title: "Platos destacados",
  columns: ["Plato", "Vendidos", "Ventas", "Costo", "Margen"],
  rows: [["Lomo al carbón", "64", "$1,920", "$650", "$1,250"], ["Pescado de temporada", "52", "$1,560", "$640", "$920"], ["Risotto de hongos", "38", "$950", "$290", "$660"]],
}
afterEach(() => {
  setCurrentPlanSlug("foodie")
  setMainPdfBranding({})
  setPdfCjkMode(false)
  __setCjkFontBinaryForTests(null)
})
describe("customized report PDF", () => {
  it("renders a sample report as a real report with selected highlights and charts, and no fabricated empty tables", () => {
    const doc = generateReportPDF([sales, dishes], options)
    expect(doc.getNumberOfPages()).toBe(1)
    const pdf = doc.output()
    expect(pdf).toContain("%PDF-")
    expect(pdf).toContain("12,450.00")
    expect(pdf).toContain("Lomo al carb")
    if (process.env.GM_REPORT_TEST_PDF) writeFileSync(process.env.GM_REPORT_TEST_PDF, Buffer.from(doc.output("arraybuffer")))
    expect(() => generateReportPDF([], options)).toThrow("empty-report")
  })
  it.each(["sous-chef", "chef-ejecutivo"] as const)("%s uses authenticated white-label settings and the business name instead of forcing GastroMetrics", (plan) => {
    setCurrentPlanSlug("foodie")
    expect(generateReportPDF([sales], options).output()).toContain("GastroMetrics")
    setCurrentPlanSlug(plan)
    setMainPdfBranding({ name: "Cocina Independiente", footer: "Mi restaurante" }, "test-owner")
    setPdfBrandingPlanReady("test-owner")
    const branded = generateReportPDF([sales], options).output()
    expect(branded).toContain("Cocina Independiente")
    expect(branded).toContain("Mi restaurante")
    expect(branded).not.toContain("GastroMetrics")
  })
  it("renders signed bars, missing trend points, extreme labels and CJK charts without invalid coordinates", () => {
    __setCjkFontBinaryForTests(readFileSync(path.join(__dirname, "../../public/fonts/NotoSansSC-Regular-subset.ttf")).toString("binary"))
    setPdfCjkMode(true)
    const points=Array.from({length: 12},(_,i)=>({label:"厨房和菜品销售成本".repeat(12),amount:i===3?null:i%2?10000:-50000,display:i===3?"—":i%2?"¥10,000.00":"-¥50,000.00"}))
    const doc=generateReportPDF([{title:"采购与库存",columns:["名称","金额"],rows:points.map(p=>[p.label,p.display]),charts:[
      {kind:"bar",title:"实际收入与退货",points},
      {kind:"line",title:"销售预测",points:points.slice(0,7)},
      {kind:"progress",title:"盘点进度",points:[{label:"厨房",amount:40,display:"4 / 10"}]},
    ]}],{...options,title:"完整报表"})
    expect(doc.getNumberOfPages()).toBeGreaterThan(1)
    expect(doc.output()).toContain("/BaseFont /NotoSansSC")
    expect(doc.output()).not.toContain(" NaN ")
  })
  it("paginates long names and large currency values, including Chinese text and searchable embedded font", () => {
    __setCjkFontBinaryForTests(readFileSync(path.join(__dirname, "../../public/fonts/NotoSansSC-Regular-subset.ttf")).toString("binary"))
    setPdfCjkMode(true)
    const doc = generateReportPDF([{ ...dishes, title: "销售与库存", rows: Array.from({length: 100}, (_, i) => ["第" + i + "道料理：特制香菇和烤蔬菜".repeat(4), "123456", "¥123,456,789.01", "¥99,987,654.32", "¥23,469,134.69"]) }], {...options, title: "自定义业务报表"})
    expect(doc.getNumberOfPages()).toBeGreaterThan(2)
    expect(doc.output()).toContain("/BaseFont /NotoSansSC")
    expect(doc.output()).toContain("/ToUnicode")
  })
})
