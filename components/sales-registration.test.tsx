import { describe, expect, it, vi } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import { SalesRegistration } from "./sales-registration"

const state = vi.hoisted(() => ({
  recipes: true, ingredients: true, products: true, menus: true, sales: true,
  records: [{ id: "first" }], reads: [] as string[],
}))
vi.mock("@/lib/storage/products", () => ({
  useSellableRecipes: (businessId: string) => { state.reads.push(businessId); return [] },
  useProductsLoaded: () => state.products,
  ensureSellablesLoaded: vi.fn(),
}))
vi.mock("@/lib/storage/ingredients", () => ({ useIngredientsLoaded: () => state.ingredients }))
vi.mock("@/lib/storage/recipes", () => ({ useRecipesLoaded: () => state.recipes }))
vi.mock("@/lib/menus", () => ({ useMenus: () => [], useMenusLoaded: () => state.menus, ensureMenusLoaded: vi.fn() }))
vi.mock("@/lib/storage/sales-imports", () => ({
  useSalesImports: (businessId: string) => { state.reads.push(businessId); return state.records },
  useSalesImportsLoaded: () => state.sales,
  ensureSalesImportsLoaded: vi.fn(),
}))
vi.mock("@/contexts/language-context", () => ({ useLanguage: () => ({ t: (key: string) => key }) }))
vi.mock("@/components/info-hint", () => ({ InfoHint: () => null }))
vi.mock("@/components/manual-sales-tab", () => ({ ManualSalesTab: ({ salesImports }: {salesImports: Array<{id:string}>}) => <div data-testid="manual">{salesImports.map(x => x.id).join(",")}</div> }))
vi.mock("@/components/sales-history-breakdown", () => ({ SalesHistoryBreakdown: ({ salesImports }: {salesImports: Array<{id:string}>}) => <div data-testid="history">{salesImports.map(x => x.id).join(",")}</div> }))
vi.mock("@/components/pos-sales-import-dialog", () => ({ POSSalesImportDialog: () => <div data-testid="import" /> }))

const doc = (props: Partial<Parameters<typeof SalesRegistration>[0]> = {}) => new DOMParser().parseFromString(renderToStaticMarkup(<SalesRegistration businessId="business-a" canAccessPos={false} canImport={true} canRecord={true} canSeeHistory={true} canCashUp={true} {...props} />), "text/html")
const reset = () => Object.assign(state, { recipes: true, ingredients: true, products: true, menus: true, sales: true, records: [{id:"first"}], reads: [] })

describe("Sales workspace cache readiness", () => {
  it("does not fetch data at all without record, history or import permission", () => {
    reset()
    expect(doc({ canImport: false, canRecord: false, canSeeHistory: false }).body.textContent).toBe("")
    expect(state.reads).toEqual([])
  })
  for (const resource of ["recipes", "ingredients", "products", "menus", "sales"] as const) {
    it(`does not render a false empty/partial history or allow import while ${resource} is not loaded`, () => {
      reset()
      state[resource] = false
      const d = doc()
      expect(d.querySelector('[role="status"]')?.textContent).toContain("common_loading")
      expect(d.querySelector('[data-testid="history"], [data-testid="manual"], [data-testid="import"]')).toBeNull()
      expect(d.querySelector("button")?.disabled).toBe(true)
      state[resource] = true
      expect(doc().querySelector('[data-testid="history"]')?.textContent).toBe("first")
    })
  }
  it("manual list and history use the same accepted scoped snapshot after change", () => {
    reset()
    state.records = [{id:"first"}, {id:"new-sale"}]
    const d = doc()
    expect(d.querySelector('[data-testid="history"]')?.textContent).toBe("first,new-sale")
    expect(d.querySelector('[data-testid="manual"]')?.textContent).toBe("first,new-sale")
    expect(state.reads).toEqual(["business-a", "business-a"])
  })
  it("keeps the existing individual grants", () => {
    reset()
    const d = doc({ canImport: false, canRecord: false, canSeeHistory: true })
    expect(d.querySelector('[data-testid="history"]')).not.toBeNull()
    expect(d.querySelector('[data-testid="manual"], [data-testid="import"]')).toBeNull()
  })
})
