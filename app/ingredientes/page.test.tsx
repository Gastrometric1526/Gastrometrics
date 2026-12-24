/** Test the actual page's cold-cache render, without needing a live account. */
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest"
import type { Ingredient } from "@/types/ingredient"

const state=vi.hoisted(()=>({
  account:{authChecked:false,isLoggedIn:false,user:null as null|{id:string;name:string}},
  business:"main", snapshots:new Map<string,Ingredient[]>(), loaded:new Set<string>(),
  listeners:new Set<()=>void>(),read:vi.fn(),ensure:vi.fn(async()=>{}),
  notify:{showSuccess:vi.fn(),showError:vi.fn(),showInfo:vi.fn()},
}))
const empty:Ingredient[]=[]
const publish=()=>state.listeners.forEach(fn=>fn())
const t=(key:string)=>key
vi.mock("next/navigation",()=>({usePathname:()=>"/ingredientes",useSearchParams:()=>new URLSearchParams(state.business==="main"?"":"business="+state.business),useRouter:()=>({push:vi.fn(),replace:vi.fn()})}))
vi.mock("next/dynamic",()=>({default:()=>()=>null}))
vi.mock("@/contexts/auth-context",()=>({useAuth:()=>state.account}))
vi.mock("@/contexts/language-context",()=>({useLanguage:()=>({t,language:"es"})}))
vi.mock("@/components/auth-guard",()=>({AuthGuard:()=>null}))
vi.mock("@/lib/plan-access",async(importOriginal)=>({...await importOriginal<typeof import("@/lib/plan-access")>(),hasFeatureAccess:()=>true,useFeatureAccess:()=>true,useTeamPreview:()=>({active:false})}))
vi.mock("@/hooks/use-notification",()=>({useNotification:()=>state.notify}))
vi.mock("@/components/sidebar",()=>({Sidebar:()=>null}))
vi.mock("@/components/cost-gate",()=>({useCanSeeCosts:()=>true,CostGate:({children}:{children:React.ReactNode})=>children}))
vi.mock("@/components/page-tours",()=>({IngredientesTour:()=>null}))
vi.mock("@/components/next-step-card",()=>({NextStepCard:()=>null}))
vi.mock("@/components/action-hint",()=>({ActionHint:()=>null}))
vi.mock("@/components/allergen-review-dialog",()=>({AllergenReviewBanner:()=>null,AllergenReviewDialog:()=>null}))
vi.mock("@/components/ingredients/ingredients-table",()=>({IngredientsTable:({items}:{items:Ingredient[]})=><div>{items.map(i=><div key={i.id} data-ingredient-row={i.id}>{i.name}</div>)}</div>}))
vi.mock("@/lib/storage/recipes",async(importOriginal)=>({...await importOriginal<typeof import("@/lib/storage/recipes")>(),useRecipes:()=>[],useRecipesLoaded:()=>true}))
vi.mock("@/lib/storage/businesses",async(importOriginal)=>({...await importOriginal<typeof import("@/lib/storage/businesses")>(),useAllBusinesses:()=>[]}))
vi.mock("@/lib/storage/ingredients",async(importOriginal)=>{
  const {useSyncExternalStore}=await import("react")
  const actual=await importOriginal<typeof import("@/lib/storage/ingredients")>()
  const subscribe=(listener:()=>void)=>{state.listeners.add(listener);return()=>{state.listeners.delete(listener)}}
  const read=(id?:string|null)=>state.snapshots.get(id||"main")??empty
  return {...actual,
    getIngredients:read,
    ensureIngredientsLoaded:state.ensure,
    useIngredients:(id?:string|null)=>{state.read(id||"main");return useSyncExternalStore(subscribe,()=>read(id),()=>empty)},
    useIngredientsLoaded:(id?:string|null)=>useSyncExternalStore(subscribe,()=>state.loaded.has(id||"main"),()=>false)
  }
})
import IngredientesPage from "./page"

;(globalThis as unknown as {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true
let el:HTMLElement;let root:Root
const ing=(name:string):Ingredient=>({id:name,name,category:"OTROS",unit:"gramos",presentation:"Bolsa",pricing:{purchasePrice:100,netContent:1000,pricePerUnit:.1}} as Ingredient)
const rows=()=>Array.from(el.querySelectorAll("[data-ingredient-row]")).map(n=>n.textContent)
const merma=()=>el.querySelector<HTMLButtonElement>('[data-tour="ingredientes-merma-button"]')
const render=()=>act(()=>root.render(<IngredientesPage/>))
beforeEach(()=>{
  state.snapshots.clear();state.loaded.clear();state.read.mockClear();state.ensure.mockClear()
  state.account={authChecked:false,isLoggedIn:false,user:null};state.business="main"
  el=document.createElement("div");document.body.appendChild(el);root=createRoot(el)
})
afterEach(()=>{act(()=>root.unmount());el.remove()})
describe("ingredients page cold and scoped catalog",()=>{
  it("waits for account before subscribing, then displays rows published after the initial render without a legacy event",async()=>{
    render()
    expect(state.read).not.toHaveBeenCalled()
    state.account={authChecked:true,isLoggedIn:true,user:{id:"owner",name:"Owner"}}
    render()
    expect(rows()).toEqual([])
    expect(merma()?.disabled).toBe(true)
    await act(async()=>{state.snapshots.set("main",[ing("Harina de trigo"),ing("Tomate")]);state.loaded.add("main");publish()})
    expect(rows()).toEqual(["Harina de trigo","Tomate"])
    expect(merma()?.disabled).toBe(false)
    // A real invalidation must clear the old catalog until a confirmed read,
    // then re-render without requiring a second page reload.
    await act(async()=>{state.loaded.delete("main");state.snapshots.delete("main");publish()})
    expect(rows()).toEqual([])
    expect(merma()?.disabled).toBe(true)
    await act(async()=>{state.snapshots.set("main",[ing("Harina de trigo")]);state.loaded.add("main");publish()})
    expect(rows()).toEqual(["Harina de trigo"])
  })
  it("re-renders late confirmed rows even when the authenticated page initially saw an empty snapshot",async()=>{
    state.account={authChecked:true,isLoggedIn:true,user:{id:"owner",name:"Owner"}}
    await act(async()=>{root.render(<IngredientesPage/>)})
    expect(rows()).toEqual([])
    await act(async()=>{state.snapshots.set("main",[ing("Late Harina")]);state.loaded.add("main");publish()})
    expect(rows()).toEqual(["Late Harina"])
    expect(merma()?.disabled).toBe(false)
  })
  it("switches the business immediately, not showing the previous business's rows in the new scope",async()=>{
    state.account={authChecked:true,isLoggedIn:true,user:{id:"owner",name:"Owner"}}
    state.snapshots.set("main",[ing("Main only")]);state.loaded.add("main");render()
    expect(rows()).toEqual(["Main only"])
    state.business="other";render();expect(rows()).toEqual([])
    await act(async()=>{state.snapshots.set("other",[ing("Other only")]);state.loaded.add("other");publish()})
    expect(rows()).toEqual(["Other only"])
  })
})
