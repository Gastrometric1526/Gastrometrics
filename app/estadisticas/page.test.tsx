/** Actual reports route + finance tab: late accepted cache snapshots must replace the cold state. */
import { act, type ReactNode } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { Recipe } from "@/types/recipe"
import type { SalesImport } from "@/types/sales-import"

const state = vi.hoisted(() => ({
  auth: { authChecked: true, isLoggedIn: true, user: { id: "owner", user_metadata: {} } as null | {id:string;user_metadata:Record<string,unknown>} },
  business: "test-biz", ready: new Set<string>(), recipes: new Map<string, Recipe[]>(), sales: new Map<string, SalesImport[]>(),
  listeners: new Set<() => void>(), subscriptions: vi.fn(), ensure: vi.fn(async () => {}),
}))
const empty: never[] = []
const t = (key: string) => key
const subscribe = (listener: () => void) => { state.listeners.add(listener); return () => { state.listeners.delete(listener) } }
const emit = () => state.listeners.forEach(fn => fn())
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(`business=${state.business}&tab=finanzas`), useRouter: () => ({push:vi.fn(),replace:vi.fn()}), usePathname: () => "/estadisticas" }))
vi.mock("@/contexts/auth-context", () => ({useAuth: () => state.auth}))
vi.mock("@/contexts/language-context", () => ({useLanguage: () => ({t,language:"es"})}))
vi.mock("@/lib/plan-access", () => ({
  // This fixture is the authorized account owner, except while auth is unresolved.
  // Reports grants imply costs in the real team policy; the signed-out state grants nothing.
  useFeatureAccess: (name:string) => !state.auth.authChecked ? null : state.auth.isLoggedIn && name !== "cash_up",
  usePart: () => !state.auth.authChecked ? null : state.auth.isLoggedIn,
  useActiveMembership: () => ({ active: false, member: null }),
  getAccessBlockReason: () => null,
}))
vi.mock("@/components/auth-guard", () => ({AuthGuard: ({children}:{children:ReactNode}) => children}))
vi.mock("@/components/sidebar", () => ({Sidebar: () => null}))
vi.mock("@/components/page-tours", () => ({EstadisticasTour: () => null}))
vi.mock("@/components/report-export-dialog", () => ({ReportExportDialog: () => null}))
vi.mock("@/components/estadisticas-panorama-info-dialog", () => ({EstadisticasPanoramaInfoDialog: () => null}))
vi.mock("@/components/estadisticas-proveedores-tab", () => ({EstadisticasProveedoresTab: () => null}))
vi.mock("@/components/estadisticas-merma-tab", () => ({EstadisticasMermaTab: () => null}))
vi.mock("@/components/estadisticas-planear-tab", () => ({EstadisticasPlanearTab: () => null}))
vi.mock("@/components/estadisticas-personal-tab", () => ({EstadisticasPersonalTab: () => null}))
vi.mock("@/components/stations-report-card", () => ({StationsReportCard: () => null}))
vi.mock("@/components/your-businesses-report", () => ({YourBusinessesReport: () => null}))
vi.mock("@/components/pos-sales-import-dialog", () => ({POSSalesImportDialog: () => null}))
vi.mock("@/components/finanzas-calculation-dialog", () => ({FinanzasCalculationDialog: () => null}))
vi.mock("@/components/sales-history-breakdown", () => ({SalesHistoryBreakdown: () => null}))
vi.mock("@/components/table-sales-insights", () => ({TableSalesInsights: () => null}))
vi.mock("@/components/cash-up-summary", () => ({CashUpSummaryCard: () => null}))
vi.mock("@/components/dish-type-sales-card", () => ({DishTypeSalesCard: () => null}))
vi.mock("@/lib/staff-schedule-store", () => ({useStaffSchedule: () => ({schedule:{shifts:[]}})}))
vi.mock("@/lib/inventory-valuation-setting", () => ({useValuationMethod: () => ["last_purchase"]}))
vi.mock("@/lib/recalculate", () => ({getPriceChangeHistory: () => empty}))
vi.mock("@/hooks/use-notification", () => ({useNotification: () => ({showError:vi.fn()})}))
vi.mock("@/hooks/use-toast", () => ({useToast: () => ({toast:vi.fn()})}))
vi.mock("@/components/feature-locked", () => ({FeatureLockedPage: () => null, FeatureLockedInline: () => null}))
vi.mock("@/components/admin-restricted", () => ({AdminRestrictedPage: () => null, AdminRestrictedInline: () => null}))
vi.mock("recharts", () => Object.fromEntries(["PieChart","Pie","Cell","BarChart","Bar","LineChart","Line","XAxis","YAxis","CartesianGrid","ResponsiveContainer","Tooltip","Legend"].map(k => [k, () => null])))
vi.mock("@/lib/storage/confirmed-receipts",()=>({useConfirmedReceiptsForFinance:()=>({rows:[],returns:[],loading:false,retry:vi.fn()})}))
vi.mock("@/lib/storage/recipes", async () => {
  const {useSyncExternalStore} = await import("react")
  const read = (id?:string|null) => state.recipes.get(id ?? "main") ?? empty
  return {isSubRecipe:()=>false, getRecipes:read, ensureRecipesLoaded:state.ensure,
    useRecipes:(id:string)=>{state.subscriptions(id);return useSyncExternalStore(subscribe,()=>read(id),()=>empty)},
    useRecipesLoaded:(id:string)=>useSyncExternalStore(subscribe,()=>state.ready.has(id),()=>false)}
})
vi.mock("@/lib/storage/sales-imports", async () => {
  const {useSyncExternalStore} = await import("react")
  const read = (id?:string|null) => state.sales.get(id ?? "main") ?? empty
  return {getSalesImports:read, ensureSalesImportsLoaded:state.ensure, deleteSalesImport:vi.fn(),
    useSalesImports:(id:string)=>useSyncExternalStore(subscribe,()=>read(id),()=>empty),
    useSalesImportsLoaded:(id:string)=>useSyncExternalStore(subscribe,()=>state.ready.has(id),()=>false)}
})
vi.mock("@/lib/storage/products", async () => {
  const {useSyncExternalStore} = await import("react")
  const read = (id:string) => state.recipes.get(id) ?? empty
  return {getSellableRecipes:read, ensureSellablesLoaded:state.ensure,
    useSellableRecipes:(id:string)=>useSyncExternalStore(subscribe,()=>read(id),()=>empty),useProductsLoaded:()=>true}
})
vi.mock("@/lib/storage/ingredients", () => ({getIngredients:()=>empty, useIngredients:()=>empty, useIngredientsLoaded:()=>true,ensureIngredientsLoaded:state.ensure}))
vi.mock("@/lib/storage/inventory", () => ({getInventory:()=>empty,useInventory:()=>empty,useInventoryLoaded:()=>true,getInventoryHistory:()=>empty,useInventoryHistory:()=>empty,useInventoryHistoryLoaded:()=>true,getInventoryStats:()=>({totalItems:0,criticalItems:0,lowItems:0,totalValue:0}),ensureInventoryLoaded:state.ensure,ensureInventoryHistoryLoaded:state.ensure}))
vi.mock("@/lib/storage/purchase-orders", () => ({getPurchaseOrders:()=>empty,usePurchaseOrders:()=>empty,usePurchaseOrdersLoaded:()=>true,ensurePurchaseOrdersLoaded:state.ensure}))
vi.mock("@/lib/menus", () => ({getMenus:()=>empty,useMenus:()=>empty,useMenusLoaded:()=>true,ensureMenusLoaded:state.ensure}))
vi.mock("@/lib/storage/businesses", () => ({getBusinessById:()=>null,getAllBusinesses:()=>empty,useAllBusinesses:()=>empty,useBusinessesLoaded:()=>true,refreshBusinesses:state.ensure}))
import EstadisticasPage from "./page"

;(globalThis as unknown as {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true
let root:Root; let element:HTMLElement
function seed(id:string, name:string) {
  const recipe: Recipe = {id:"e2e-j07",name,plate:"Plato principal",servings:1,procedure:[],businessId:id,metadata:{createdAt:"2026-12-24T00:00:00Z",updatedAt:"2026-12-24T00:00:00Z",version:1},classification:"Línea caliente",pricingMethod:"food_cost",isv:15,salesCommissionPercent:10,yieldAmount:1,yieldUnit:"porciones",totalCost:35,costPerServing:35,unitPrice:115,customUnitPrice:115,ingredients:[],createdAt:"2026-12-24T00:00:00Z",updatedAt:"2026-12-24T00:00:00Z"}
  state.recipes.set(id,[recipe]); state.sales.set(id,[{id:"sale",businessId:id,fileName:"Manual",importedAt:"2026-12-24T00:00:00Z",periodStart:"2026-12-24",periodEnd:"2026-12-24",totalRevenue:1150,totalTheoreticalCost:350,lineCount:1,unmatchedDishNames:[],lines:[{id:"line",rawDishName:name,recipeId:"e2e-j07",quantity:10,unitPrice:115,revenue:1150,theoreticalCost:350,date:"2026-12-24T18:00:00"}],source:"manual"}]);state.ready.add(id)
}
beforeEach(()=>{state.ready.clear();state.recipes.clear();state.sales.clear();state.business="test-biz";state.auth={authChecked:true,isLoggedIn:true,user:{id:"owner",user_metadata:{}}};state.subscriptions.mockClear();element=document.createElement("div");document.body.appendChild(element);root=createRoot(element)})
afterEach(()=>{act(()=>root.unmount());element.remove()})
describe("scoped reports route",()=>{
  it("renders authenticated late sale and recipe snapshots without false-empty state; computes commission-adjusted 535",async()=>{
    await act(async()=>root.render(<EstadisticasPage/>))
    await act(async()=>{seed("test-biz","Plato J-07");emit()})
    expect(element.textContent).toContain("Plato J-07")
    expect(element.textContent).not.toContain("estadisticas_empty_title")
    expect(element.textContent).toContain("535.00")
    expect(element.textContent).not.toContain("650.00")
  })
  it("never mounts report data before auth, and hides prior business rows on switch",async()=>{
    state.auth={authChecked:false,isLoggedIn:false,user:null}
    await act(async()=>root.render(<EstadisticasPage/>))
    expect(state.subscriptions).not.toHaveBeenCalled()
    state.auth={authChecked:true,isLoggedIn:true,user:{id:"owner",user_metadata:{}}};seed("test-biz","Old scope dish")
    await act(async()=>root.render(<EstadisticasPage/>))
    expect(element.textContent).toContain("Old scope dish")
    state.business="other";await act(async()=>root.render(<EstadisticasPage/>)); expect(element.textContent).not.toContain("Old scope dish")
    await act(async()=>{seed("other","Other scope dish");emit()});expect(element.textContent).toContain("Other scope dish")
    expect(element.textContent).not.toContain("Old scope dish")
  })
})
