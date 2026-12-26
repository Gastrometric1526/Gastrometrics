import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { EstadisticasPlanearTab } from "./estadisticas-planear-tab"
import type { MonthlyBudget } from "@/lib/forecast"

const state = vi.hoisted(() => ({ budget: null as MonthlyBudget|null, ready: true, businessesReady: true, recipes: [] as any[], menus: [] as any[], imports: [] as any[], saved: vi.fn() }))
const staffSchedule = vi.hoisted(() => ({ shifts: [] }))
vi.mock("@/contexts/language-context", () => ({ useLanguage: () => ({ t: (key:string)=>key, language:"en" }) }))
vi.mock("@/contexts/auth-context", () => ({ useAuth: () => ({ user: { id: "synthetic", user_metadata: {} } }) }))
vi.mock("@/lib/plan-access", () => ({ useActiveMembership:()=>({active:false}), useFeatureAccess:()=>true }))
vi.mock("@/components/cost-gate", () => ({CostOnly:({children}:{children:React.ReactNode})=>children}))
vi.mock("@/components/info-hint", () => ({ InfoHint:()=>null }))
vi.mock("@/components/calc-help", () => ({ CalcHelp:()=>null }))
vi.mock("@/lib/budget-setting", () => ({useBudget:()=>[state.budget,state.saved]}))
vi.mock("@/lib/staff-schedule-store", () => ({useStaffSchedule:()=>({schedule:staffSchedule})}))
vi.mock("@/lib/storage/sales-imports", () => ({getSalesImports:()=>state.imports,useSalesImports:()=>state.imports}))
vi.mock("@/lib/storage/products", () => ({getSellableRecipes:()=>state.recipes,useSellableRecipes:()=>state.recipes,useProductsLoaded:()=>state.ready,ensureProductsLoaded:vi.fn()}))
vi.mock("@/lib/menus", () => ({getMenus:()=>state.menus,useMenus:()=>state.menus}))
vi.mock("@/lib/storage/businesses", () => ({getBusinessById:()=>null,useAllBusinesses:()=>[],useBusinessesLoaded:()=>state.businessesReady,refreshBusinesses:vi.fn()}))
vi.mock("@/lib/currency", () => ({formatCurrency:(n:number)=>String(n)}))
vi.mock("@/components/ui/dialog", () => {
  const wrap=({children}:{children:React.ReactNode})=><div>{children}</div>
  return {Dialog:({children,open}:{children:React.ReactNode;open:boolean})=>open?<div role="dialog">{children}</div>:null,DialogContent:wrap,DialogTitle:wrap,DialogDescription:wrap,DialogFooter:wrap,DialogHeader:wrap}
})
vi.mock("@/components/ui/numeric-input", () => ({NumericInput:({value,onChange}:{value:number;onChange:(n:number)=>void})=><input value={value} onChange={e=>onChange(Number(e.target.value))}/> }))
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let host: HTMLDivElement, root: ReturnType<typeof createRoot>
const prior={sales:12000,foodCostPercent:28,labor:1000,otherExpenses:2000}
const revised={sales:15000,foodCostPercent:29,labor:1200,otherExpenses:2500}
const render=()=>act(async()=>root.render(<EstadisticasPlanearTab businessId="main"/>))
const click=(el:Element|null)=>act(async()=>{(el as HTMLButtonElement).click()})
const inputValues=()=>Array.from(host.querySelectorAll<HTMLInputElement>('[role="dialog"] input')).map(e=>Number(e.value))
beforeEach(()=>{
  Object.assign(state,{budget:null,ready:true,businessesReady:true,recipes:[],menus:[],imports:[]})
  state.saved.mockReset().mockResolvedValue(true)
  host=document.createElement("div");document.body.appendChild(host);root=createRoot(host)
})
afterEach(()=>{act(()=>root.unmount());host.remove()})
describe("Planning budget dialog",()=>{
  it("loads current values when opened, then discards stale state when reopened",async()=>{
    await render()
    state.budget=prior
    await render()
    await click(host.querySelector('[data-testid="budget-edit"]'))
    expect(inputValues()).toEqual([12000,28,1000,2000])
    await click([...host.querySelectorAll('button')].find(x=>x.textContent==='common_cancel')!)
    state.budget=revised
    await render()
    await click(host.querySelector('[data-testid="budget-edit"]'))
    expect(inputValues()).toEqual([15000,29,1200,2500])
  })
  it("does not present a financial projection or editable budget while products are still loading",async()=>{
    state.budget=prior;state.ready=false
    await render()
    expect(host.querySelector('[data-testid="budget-edit"]')).toBeNull()
    expect(host.textContent).not.toContain('budget_expected_profit')
    expect(host.querySelector('[role="status"]')?.textContent).toContain('common_loading')
    state.ready=true
    await render()
    expect(host.querySelector('[data-testid="budget-edit"]')).not.toBeNull()
    expect(host.textContent).toContain('budget_expected_profit')
  })
  it("recalculates the projection after the linked sellable's tax arrives",async()=>{
    vi.setSystemTime(new Date(2026,11,31,12))
    try {
      state.budget={sales:115,foodCostPercent:30,labor:0,otherExpenses:0}
      state.imports=[{id:"sale",importedAt:"2026-12-31",lines:[{id:"line",rawDishName:"Synthetic",recipeId:"r1",quantity:1,revenue:115,theoreticalCost:40,date:"2026-12-31"}]}]
      const profit=()=>[...host.querySelectorAll('p')].find(x=>x.textContent==='budget_expected_profit')?.nextElementSibling?.textContent
      await render()
      expect(profit()).toBe("75")
      state.recipes=[{id:"r1",name:"Synthetic",unitPrice:115,taxMode:"included",isv:15}]
      await render()
      expect(profit()).toBe("60")
    } finally {vi.useRealTimers()}
  })

})
