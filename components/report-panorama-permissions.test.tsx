import { describe, expect, it, vi } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import EstadisticasPage from "@/app/estadisticas/page"
import { memberHasPart } from "@/lib/team-parts"

const state = vi.hoisted(() => ({ costs:false, tab:"panorama", grant:true }))
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams({business:"synthetic",tab:state.tab}), usePathname:()=>"/estadisticas" }))
vi.mock("@/contexts/auth-context", () => ({ useAuth: () => ({ user:{id:"synthetic-user"}, authChecked:true,isLoggedIn:true }) }))
vi.mock("@/contexts/language-context", () => ({ useLanguage: () => ({ t: (key:string)=>key, language:"en" }) }))
vi.mock("@/lib/plan-access", () => ({ useFeatureAccess:()=>state.grant, useActiveMembership:()=>({active:true,member:null}), usePart:()=>state.costs, getAccessBlockReason:()=>"admin" }))
vi.mock("@/components/auth-guard", () => ({ AuthGuard:({children}:{children:React.ReactNode})=>children }))
vi.mock("@/components/sidebar", () => ({ Sidebar:()=>null }))
vi.mock("@/components/sales-reports-nav", () => ({ SalesReportsNav:()=>null }))
vi.mock("@/components/page-tours", () => ({ EstadisticasTour:()=>null }))
vi.mock("@/components/info-hint", () => ({ InfoHint:()=>null }))
vi.mock("@/components/stations-report-card", () => ({ StationsReportCard:()=> <div data-testid="stations"/> }))
vi.mock("@/components/estadisticas-panorama-info-dialog", () => ({ EstadisticasPanoramaInfoDialog:()=>null }))
vi.mock("@/components/report-export-dialog", () => ({ ReportExportDialog:()=> <div data-testid="report-pdf"/> }))
vi.mock("@/components/estadisticas-finanzas-tab", () => ({ EstadisticasFinanzasTab:()=> <div data-testid="finance"/> }))
vi.mock("@/components/estadisticas-proveedores-tab", () => ({ EstadisticasProveedoresTab:()=> <div data-testid="supplier"/> }))
vi.mock("@/components/estadisticas-planear-tab", () => ({ EstadisticasPlanearTab:()=> <div data-testid="planning"/> }))
vi.mock("@/components/estadisticas-personal-tab", () => ({ EstadisticasPersonalTab:()=> <div data-testid="staff"/> }))
vi.mock("@/components/estadisticas-merma-tab", () => ({ EstadisticasMermaTab:()=> <div data-testid="waste"/> }))
vi.mock("@/components/feature-locked", () => ({ FeatureLockedPage:()=>null, FeatureLockedInline:()=>null }))
vi.mock("@/components/admin-restricted", () => ({ AdminRestrictedPage:()=> <div data-testid="restricted"/>, AdminRestrictedInline:()=>null }))
vi.mock("recharts", () => ({ ResponsiveContainer:()=>null, PieChart:()=>null, Pie:()=>null, Cell:()=>null, BarChart:()=>null, Bar:()=>null, LineChart:()=>null, Line:()=>null, XAxis:()=>null, YAxis:()=>null, CartesianGrid:()=>null, Tooltip:()=>null, Legend:()=>null }))
vi.mock("@/components/ui/tabs", async () => {
  const {createElement}=await import("react")
  const wrap=({children}:{children:React.ReactNode})=>createElement("div",null,children)
  return {Tabs:wrap,TabsList:wrap,TabsTrigger:wrap,TabsContent:wrap}
})
vi.mock("@/lib/storage/recipes", () => ({
  isSubRecipe:()=>false, useRecipes:()=>[{id:"recipe",name:"Synthetic dish",unitPrice:200,costPerServing:70,yieldAmount:1,totalCost:70,classification:"Plato fuerte",ingredients:[]}],
  useRecipesLoaded:()=>true,ensureRecipesLoaded:vi.fn(),
}))
vi.mock("@/lib/storage/ingredients", () => ({
  useIngredients:()=>[{id:"ing",name:"Synthetic ingredient",category:"RES",unit:"kg",pricing:{pricePerUnit:789.13,netContent:1}}],
  useIngredientsLoaded:()=>true,ensureIngredientsLoaded:vi.fn(),
}))
vi.mock("@/lib/menus", () => ({useMenus:()=>[{id:"menu"}],useMenusLoaded:()=>true,ensureMenusLoaded:vi.fn()}))
vi.mock("@/lib/storage/inventory", () => ({
  useInventory:()=>[{id:"ing",name:"Synthetic ingredient",currentStock:1,category:"RES"}],
  useInventoryLoaded:()=>true,ensureInventoryLoaded:vi.fn(),getInventoryStats:()=>({totalItems:5,lowItems:2,criticalItems:1}),
}))
vi.mock("@/lib/storage/purchase-orders", () => ({
  usePurchaseOrders:()=>[{id:"po",total:56789.2}],usePurchaseOrdersLoaded:()=>true,ensurePurchaseOrdersLoaded:vi.fn(),
}))
vi.mock("@/lib/storage/sales-imports", () => ({
  useSalesImports:()=>[{id:"sale"}],useSalesImportsLoaded:()=>true,ensureSalesImportsLoaded:vi.fn(),
}))
vi.mock("@/lib/recalculate", () => ({getPriceChangeHistory:()=>[]}))
vi.mock("@/lib/inventory-value", () => ({ buildPackageContentLookup:()=>new Map() }))
vi.mock("@/lib/inventory-valuation", () => ({valueInventory:()=>({totals:{weighted:987654.3},lines:[{id:"ing",value:{weighted:987654.3}}]}),valueByCategory:()=>[["RES",987654.3]]}))
vi.mock("@/lib/inventory-valuation-setting", () => ({useValuationMethod:()=>["weighted"]}))
vi.mock("@/lib/currency", () => ({formatCurrency:(n:number)=>String(n),formatUnitPrice:(n:number)=>String(n)}))

const draw=()=>new DOMParser().parseFromString(renderToStaticMarkup(<EstadisticasPage/>),"text/html")
describe("Panorama defensive cost visibility and existing entitlement", ()=>{
  it("preserves the current implied cost grant: report modules imply costs; sales history alone does not", ()=>{
    expect(memberHasPart(["parts_v1","stats_panorama"],"info.costs")).toBe(true)
    expect(memberHasPart(["parts_v1","stats_finance"],"info.costs")).toBe(true)
    expect(memberHasPart(["parts_v1","sales_history","pdf.sales_history"],"info.costs")).toBe(false)
  })
  it("while actual cost grant is unknown or inconsistent, shows operational counts not sensitive monetary values/panes", ()=>{
    Object.assign(state,{costs:false,grant:true,tab:"panorama"})
    const d=draw()
    expect(d.body.textContent).toContain("estadisticas_stat_recipes")
    expect(d.body.textContent).toContain("estadisticas_stat_ingredients")
    expect(d.body.textContent).toContain("inventario_stat_total_products")
    expect(d.body.textContent).toContain("estadisticas_stat_low_critical_inventory")
    for(const text of ["estadisticas_stat_avg_margin","estadisticas_stat_avg_cost_percent","estadisticas_best_margin_title","estadisticas_lowest_margin_title","estadisticas_most_spent_ingredients_title","estadisticas_most_expensive_ingredients_title","estadisticas_inventory_value_by_category_title","987654.3","56789.2","789.13"]) expect(d.body.textContent).not.toContain(text)
    expect(d.querySelector('[data-testid="finance"],[data-testid="supplier"],[data-testid="report-pdf"]')).toBeNull()
    for(const marker of ["stations","planning","staff","waste"]) expect(d.querySelector(`[data-testid="${marker}"]`)).not.toBeNull()
  })
  it("authorized report member continues seeing the existing cost fields and export entry", ()=>{
    Object.assign(state,{costs:true,grant:true,tab:"panorama"})
    const d=draw()
    expect(d.body.textContent).toContain("estadisticas_stat_avg_margin")
    expect(d.body.textContent).toContain("987654.3")
    expect(d.body.textContent).toContain("56789.2")
    for(const marker of ["finance","supplier","report-pdf"]) expect(d.querySelector(`[data-testid="${marker}"]`)).not.toBeNull()
  })
  it("does not grant panorama independently to no-cost sales-history users", ()=>{
    Object.assign(state,{costs:false,grant:false})
    expect(draw().querySelector('[data-testid="restricted"]')).not.toBeNull()
  })
})
