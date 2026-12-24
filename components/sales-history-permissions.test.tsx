import { afterEach, describe, expect, it, vi } from "vitest"
import { act } from "react"
import { createRoot } from "react-dom/client"
import { SalesHistoryBreakdown } from "./sales-history-breakdown"

const state = vi.hoisted(() => ({
  costs: false, runtimeCosts: false, pdf: true as boolean | null, runtimePdf: true, history: true,
  download: vi.fn(),
}))
vi.mock("@/lib/plan-access", () => ({
  usePdfAccess: () => state.pdf,
  usePart: () => state.costs,
  hasFeatureAccess: () => state.history,
  hasPart: () => state.runtimeCosts,
  hasPdfAccess: () => state.runtimePdf,
}))
vi.mock("@/contexts/language-context", () => ({ useLanguage: () => ({ t: (key:string) => key, language:"en" }) }))
vi.mock("@/components/info-hint", () => ({ InfoHint: () => null }))
vi.mock("@/lib/pdf/sales-history-pdf-generator", () => ({ downloadSalesHistoryPDF: state.download }))
vi.mock("@/lib/storage/businesses", () => ({ getBusinessById: () => null }))
vi.mock("@/lib/currency", () => ({ formatCurrency: (n:number) => String(n) }))
vi.mock("@/lib/sales-analytics", () => ({
  aggregateSalesByPeriod: () => [{
    periodKey: "2099-01-01", startDate: "2099-01-01", endDate: "2099-01-01",
    revenue: 1234, quantitySold: 42, contributionMargin: 456, contributionMarginPercent: 73.4,
    dishes: [{ name: "Synthetic dish", recipeId: "id", quantitySold: 42, revenue: 1234, contributionMarginPercent: 68.2 }],
  }],
  periodsTotals: () => ({ revenue:1234, quantitySold:42, avgTicket:29.38, marginPercent:73.4, unlinkedCount:1, unlinkedPercent:3.2 }),
}))
vi.mock("recharts", () => ({
  ResponsiveContainer: () => null, BarChart: () => null, XAxis: () => null, YAxis: () => null, CartesianGrid: () => null, Tooltip: () => null, Bar: () => null,
}))
vi.mock("@/components/ui/accordion", async () => {
  const {createElement} = await import("react")
  const wrap = ({children}: {children: React.ReactNode}) => createElement("div", null, children)
  return { Accordion:wrap, AccordionContent:wrap, AccordionItem:wrap, AccordionTrigger:wrap }
})
vi.mock("@/components/ui/select", async () => {
  const {createElement} = await import("react")
  const wrap = ({children}: {children: React.ReactNode}) => createElement("div", null, children)
  return { Select:wrap, SelectContent:wrap, SelectItem:wrap, SelectTrigger:wrap, SelectValue:wrap }
})
let mounted: ReturnType<typeof createRoot> | null = null
let container: HTMLDivElement | null = null
const draw = () => {
  container=document.createElement("div")
  document.body.append(container)
  mounted=createRoot(container)
  act(() => mounted!.render(<SalesHistoryBreakdown salesImports={[]} recipes={[]} menus={[]} businessId="test-only" />))
  return container
}
const button = (el: HTMLElement) => Array.from(el.querySelectorAll("button")).find(b => b.textContent?.includes("sales_history_export_pdf"))
afterEach(() => {
  if (mounted) act(() => mounted!.unmount())
  container?.remove()
  mounted=null;container=null
  state.download.mockClear()
})
describe("Sales history cost information and PDF permissions", () => {
  it("preserves revenue, units and sale price but omits margin, cost coverage and PDF for a no-cost user", () => {
    Object.assign(state,{costs:false,runtimeCosts:false,pdf:true,runtimePdf:true,history:true})
    const d=draw()
    expect(d.textContent).toContain("sales_history_kpi_revenue")
    expect(d.textContent).toContain("1234")
    expect(d.textContent).toContain("sales_history_kpi_units")
    expect(d.textContent).toContain("42")
    expect(d.textContent).toContain("sales_history_avg_unit_price")
    expect(d.textContent).not.toContain("sales_history_kpi_margin")
    expect(d.textContent).not.toContain("sales_history_col_margin")
    expect(d.textContent).not.toContain("73.4%")
    expect(d.textContent).not.toContain("68.2%")
    expect(d.querySelector('[data-testid="sales-history-unlinked"]')).toBeNull()
    expect(button(d)).toBeUndefined()
    expect(state.download).not.toHaveBeenCalled()
  })
  it("shows margins when costs allowed, but not admin PDF while export permission is unresolved", () => {
    Object.assign(state,{costs:true,runtimeCosts:true,pdf:null,runtimePdf:false,history:true})
    const d=draw()
    expect(d.textContent).toContain("73.4%")
    expect(d.textContent).toContain("68.2%")
    expect(button(d)).toBeUndefined()
  })
  it("allows approved PDF only with both cost and PDF grant, rechecking just before export", () => {
    Object.assign(state,{costs:true,runtimeCosts:true,pdf:true,runtimePdf:true,history:true})
    const d=draw()
    const exportButton=button(d)!
    expect(exportButton).toBeTruthy()
    state.runtimeCosts=false
    act(()=>exportButton.click())
    expect(state.download).not.toHaveBeenCalled()
    state.runtimeCosts=true
    state.runtimePdf=false
    act(()=>exportButton.click())
    expect(state.download).not.toHaveBeenCalled()
    state.runtimePdf=true
    state.history=false
    act(()=>exportButton.click())
    expect(state.download).not.toHaveBeenCalled()
    state.history=true
    act(()=>exportButton.click())
    expect(state.download).toHaveBeenCalledTimes(1)
  })
})
