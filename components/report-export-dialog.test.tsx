import { afterEach, describe, expect, it, vi } from "vitest"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import translations from "@/lib/i18n/all-translations"

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const permissions = vi.hoisted(() => ({ pdf: true, costs: true, finance: false, timing:false }))
vi.mock("@/lib/plan-access", () => ({
  hasFeatureAccess: (name:string) => name==="pos_pro"?permissions.timing:true,
  hasActiveMembership:()=>false,
  useActiveMembership:()=>({active:false,member:null}),
  hasPart: () => permissions.costs,
  hasPdfAccess: () => permissions.pdf,
  usePdfAccess: () => permissions.pdf,
  usePart: () => permissions.costs,
  useFeatureAccess: (name: string) => name === "stats_finance" ? permissions.finance : name==="pos_pro"?permissions.timing:true,
}))
vi.mock("@/contexts/language-context", () => ({
  useLanguage: () => ({ language: "es", t: (key: string) => (translations.es as Record<string, string>)[key] ?? key }),
}))
vi.mock("@/contexts/auth-context", () => ({ useAuth: () => ({ user: { id: "test-owner" } }) }))
const io = vi.hoisted(() => ({ showError: vi.fn(), download: vi.fn(), fetch: vi.fn<(_business?: string | null) => Promise<unknown[]>>(() => Promise.reject(new Error("network error"))), account: "test-owner" }))
vi.mock("@/lib/supabase/client", () => ({ getSupabaseBrowserClient: () => ({ auth: { getUser: async () => ({ data: { user: { id: io.account } }, error: null }) } }) }))
vi.mock("@/hooks/use-notification", () => ({ useNotification: () => ({ showError: io.showError }) }))
vi.mock("@/lib/storage/recipes", () => ({ fetchRecipesForReport: io.fetch }))
vi.mock("@/lib/storage/ingredients", () => ({ fetchIngredientsForReport: () => Promise.resolve([]) }))
vi.mock("@/lib/storage/inventory", () => ({ fetchInventoryForReport: () => Promise.resolve([]) }))
vi.mock("@/lib/storage/purchase-orders", () => ({ fetchOrdersForReport: () => Promise.resolve([]) }))
vi.mock("@/lib/menus", () => ({ fetchMenusForReport: () => Promise.resolve([]) }))
vi.mock("@/lib/pdf/report-pdf-generator", () => ({ downloadReportPDF: io.download }))


import { ReportExportDialog } from "./report-export-dialog"

let root: Root | undefined
let container: HTMLDivElement | undefined
const mount = (businessId = "main") => {
  container = document.body.appendChild(document.createElement("div"))
  root = createRoot(container)
  act(() => root!.render(<ReportExportDialog businessId={businessId} />))
}
const button = (text: string, scope: ParentNode = document) =>
  [...scope.querySelectorAll("button")].find((b) => b.textContent?.trim() === text) as HTMLButtonElement
afterEach(() => {
  if (root) act(() => root!.unmount())
  container?.remove()
  root = undefined
  permissions.pdf = true; permissions.costs = true; permissions.finance = false; permissions.timing=false
  io.account = "test-owner"; io.fetch.mockReset().mockRejectedValue(new Error("network error")); io.download.mockClear(); io.showError.mockClear()
})

describe("report export UI selection and error handling", () => {
  it("only lets the user choose authorized sections, select all and clear without exporting", () => {
    mount()
    act(() => document.querySelector<HTMLElement>('[data-testid="report-export-button"]')!.click())
    const dialog = document.querySelector<HTMLElement>('[data-testid="report-export-dialog"]')!
    expect(dialog).toBeTruthy()
    expect(dialog.textContent).toContain("Estado actual")
    expect(dialog.textContent).not.toContain("Estado de resultados simplificado")
    expect(dialog.textContent).not.toContain("Historial de ventas")
    act(() => button("Seleccionar todo", dialog).click())
    expect(dialog.querySelectorAll('[role="checkbox"][aria-checked="true"]').length).toBeGreaterThan(1)
    act(() => button("Limpiar selección", dialog).click())
    expect(dialog.querySelectorAll('[role="checkbox"][aria-checked="true"]')).toHaveLength(0)
    expect(button("Exportar PDF", dialog).disabled).toBe(true)
  })
  it("complete report selects all 15 permitted sections, then a smaller custom selection remains possible", () => {
    permissions.finance = true
    mount("biz-test")
    act(() => document.querySelector<HTMLElement>('[data-testid="report-export-button"]')!.click())
    const dialog = document.querySelector<HTMLElement>('[data-testid="report-export-dialog"]')!
    act(() => button("Reporte completo",dialog).click())
    expect(button("Reporte completo",dialog).getAttribute("aria-pressed")).toBe("true")
    expect(dialog.querySelectorAll('[role="checkbox"][aria-checked="true"]')).toHaveLength(15)
    act(() => (dialog.querySelector('[role="checkbox"]') as HTMLElement).click())
    expect(button("Reporte personalizado",dialog).getAttribute("aria-pressed")).toBe("true")
    expect(dialog.querySelectorAll('[role="checkbox"][aria-checked="true"]')).toHaveLength(14)
    act(() => button("Limpiar selección",dialog).click())
    expect(button("Exportar PDF",dialog).disabled).toBe(true)
  })
  it("offers the service timing section only to the eligible owner",()=>{
    permissions.finance=true;permissions.timing=true
    mount("biz-test")
    act(()=>document.querySelector<HTMLElement>('[data-testid="report-export-button"]')!.click())
    const dialog=document.querySelector<HTMLElement>('[data-testid="report-export-dialog"]')!
    act(()=>button("Reporte completo",dialog).click())
    expect(dialog.textContent).toContain("Tiempos de servicio")
    expect(dialog.querySelectorAll('[role="checkbox"][aria-checked="true"]')).toHaveLength(16)
  })
  it("complete report never selects hidden finance/staff sections", () => {
    mount()
    act(() => document.querySelector<HTMLElement>('[data-testid="report-export-button"]')!.click())
    const dialog = document.querySelector<HTMLElement>('[data-testid="report-export-dialog"]')!
    act(() => button("Reporte completo",dialog).click())
    expect(dialog.querySelectorAll('[role="checkbox"][aria-checked="true"]')).toHaveLength(9)
    expect(dialog.textContent).not.toContain("Historial de ventas")
  })
  it("does not download an empty-looking report when a required read fails", async () => {
    mount()
    act(() => document.querySelector<HTMLElement>('[data-testid="report-export-button"]')!.click())
    const dialog = document.querySelector<HTMLElement>('[data-testid="report-export-dialog"]')!
    await act(async () => button("Exportar PDF", dialog).click())
    expect(io.fetch).toHaveBeenCalledWith("main")
    expect(io.showError).toHaveBeenCalled()
    expect(io.download).not.toHaveBeenCalled()
    expect(document.querySelector('[data-testid="report-export-dialog"]')).toBeTruthy()
  })
  it.each([1000, 1634])("exports all %s verified rows from the paginated reader", async count => {
    io.fetch.mockResolvedValueOnce(Array.from({length: count}, (_, i) => ({ id: "r"+i, name: "Recipe "+i, businessId: "main", ingredients: [], totalCost: 1, costPerServing: 1, unitPrice: 3, classification: "Platos fuertes" })))
    mount()
    act(() => document.querySelector<HTMLElement>('[data-testid="report-export-button"]')!.click())
    const dialog = document.querySelector<HTMLElement>('[data-testid="report-export-dialog"]')!
    await act(async () => button("Exportar PDF", dialog).click())
    expect(io.showError).not.toHaveBeenCalled()
    expect(io.download).toHaveBeenCalledTimes(1)
    expect(io.download.mock.calls[0][0][0].rows).toContainEqual(["Recetas", String(count)])
  })
  it("does not export paginated results if authenticated account changed", async () => {
    io.fetch.mockResolvedValueOnce([])
    io.account = "different-account"
    mount()
    act(() => document.querySelector<HTMLElement>('[data-testid="report-export-button"]')!.click())
    const dialog = document.querySelector<HTMLElement>('[data-testid="report-export-dialog"]')!
    await act(async () => button("Exportar PDF", dialog).click())
    expect(io.showError).toHaveBeenCalled()
    expect(io.download).not.toHaveBeenCalled()
  })
  it("does not render a download entry point without the dedicated PDF or cost permission", () => {
    permissions.pdf = false
    mount()
    expect(document.querySelector('[data-testid="report-export-button"]')).toBeNull()
    permissions.pdf = true
    permissions.costs = false
    act(() => root!.render(<ReportExportDialog businessId="main" />))
    expect(document.querySelector('[data-testid="report-export-button"]')).toBeNull()
  })
})
