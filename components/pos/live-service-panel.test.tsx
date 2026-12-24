import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { publicServiceProgress, type LiveServiceCard, type ServiceCommand, type ServiceTicket } from "@/lib/live-service"
import { randomUUID } from "node:crypto"
import type { Menu } from "@/lib/types/menus"
import type { Recipe } from "@/types/recipe"
import type { PosOrder } from "@/types/pos"

const state=vi.hoisted(()=>({cards:[] as LiveServiceCard[],listeners:new Set<()=>void>(),mutate:vi.fn(),display:vi.fn(),error:null as string|null}))
const t=(key:string)=>key
vi.mock("@/contexts/language-context",()=>({useLanguage:()=>({t,language:"es"})}))
vi.mock("@/lib/storage/stations",()=>({fetchStationsForReport:async()=>({stations:[{id:"hot",name:"Hot",classifications:[],productIds:[]},{id:"cold",name:"Cold",classifications:[],productIds:[]}]})}))
vi.mock("@/components/service-card-dialog",()=>({ServiceCardDialog:()=>null}))
vi.mock("./use-public-service-display",()=>({usePublicServiceDisplay:()=>({available:true,active:false,open:state.display,close:vi.fn()})}))
vi.mock("./use-live-service",async()=>{const {useSyncExternalStore}=await import("react");return {useLiveService:()=>({cards:useSyncExternalStore(cb=>{state.listeners.add(cb);return()=>{state.listeners.delete(cb)}},()=>state.cards),loaded:true,saving:false,error:state.error,online:true,refresh:vi.fn(),mutate:state.mutate})}})
import { LiveServicePanel } from "./live-service-panel"
const at="2026-12-24T18:00:00Z"
const makeCard=():LiveServiceCard=>({id:randomUUID(),orderId:"pos-only",revision:1,updatedAt:at,archivedAt:null,label:"Table twelve",mode:"restaurant",covers:12,date:"2026-12-24",notes:"Operational note",arrivedAt:at,seatedAt:at,departedAt:null,tickets:Array.from({length:24},(_,i):ServiceTicket=>({id:randomUUID(),seat:i%12+1,quantity:1,course:i<12?1:2,courseLabel:i<12?"Starter":"Main",dish:i<12?"Salad":"Fish",menuId:null,menuLabel:"",recipeId:null,station:i<12?"Cold":"Hot",restriction:i===0?"No nuts":"",state:"hold",events:[{state:"hold",at,by:"owner"}],confirmedAt:null,confirmedBy:null}))})
;(globalThis as unknown as {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true
let root:Root;let el:HTMLElement
function render(roles={orders:true,kitchen:true}){return act(()=>root.render(<LiveServicePanel userId="owner" businessId="main" roles={roles} orders={[]} menus={[]} recipes={[]} canPrint={false}/>))}
const button=(name:string)=>Array.from(el.querySelectorAll("button")).find(b=>b.textContent?.trim()===name)
const click=async (target:HTMLButtonElement|undefined)=>{expect(target).toBeTruthy();await act(async()=>target!.click())}
const publish=()=>state.listeners.forEach(fn=>fn())
beforeEach(()=>{
  state.cards=[makeCard()];state.error=null;state.mutate.mockReset();state.display.mockClear();el=document.createElement("div");document.body.appendChild(el);root=createRoot(el)
  state.mutate.mockImplementation(async(id:string,revision:number|null,cmd:ServiceCommand)=>{
    if(cmd.action==="create"){
      expect(revision).toBeNull()
      const next:LiveServiceCard={...cmd.draft,id,orderId:cmd.orderId,revision:1,updatedAt:at,archivedAt:null,arrivedAt:null,seatedAt:null,departedAt:null,tickets:cmd.draft.tickets.map(x=>({...x,state:"hold",events:[{state:"hold",at,by:"owner"}],confirmedAt:null,confirmedBy:null}))}
      state.cards=[next,...state.cards];publish();return next
    }
    const card=state.cards.find(c=>c.id===id)!;expect(revision).toBe(card.revision)
    let next=card
    if(cmd.action==="advance")next={...card,revision:card.revision+1,tickets:card.tickets.map(x=>cmd.ids.includes(x.id)?{...x,state:cmd.state,events:[...x.events,{state:cmd.state,at,by:"owner"}]}:x)}
    if(cmd.action==="confirm")next={...card,revision:card.revision+1,tickets:card.tickets.map(x=>cmd.ids.includes(x.id)?{...x,confirmedAt:at,confirmedBy:"cook"}:x)}
    if(cmd.action==="time")next={...card,revision:card.revision+1,[cmd.field]:at}
    if(cmd.action==="archive"){next={...card,revision:card.revision+1,archivedAt:at};state.cards=state.cards.filter(c=>c.id!==id);publish();return next}
    state.cards=[next];publish();return next
  })
})
afterEach(()=>{act(()=>root.unmount());el.remove()})
describe("actual live service panel",()=>{
  it("creates a 12-cover linked card from a menu with explicit, stable accessible alternative selectors",async()=>{
    state.cards=[]
    const recipes=[{id:"starter",name:"Salad"},{id:"fish",name:"Fish"},{id:"beef",name:"Beef"}].map(r=>({...r,classification:"Hot"})) as Recipe[]
    const menu:Menu={id:"menu",businessId:"main",name:"Tasting",createdAt:at,updatedAt:at,steps:[{id:"entry",name:"Starter",order:1},{id:"main",name:"Main",order:2,choice:"one"}],items:[
      {id:"item-s",recipeId:"starter",section:"entrada",stepId:"entry",enabled:true},
      {id:"item-a",recipeId:"fish",section:"fuerte",stepId:"main",enabled:true},
      {id:"item-b",recipeId:"beef",section:"fuerte",stepId:"main",enabled:true},
    ]}
    const order:PosOrder={id:"order",tableId:null,tableLabel:"Table twelve",areaName:null,channel:"takeaway",guests:12,waiter:null,openedAt:at,status:"open",items:[],updatedAt:at,rev:1}
    act(()=>root.render(<LiveServicePanel userId="owner" businessId="main" roles={{orders:true,kitchen:true}} orders={[order]} menus={[menu]} recipes={recipes} canPrint={false}/>))
    await click(button("live_service_new"))
    const select=async(label:string,value:string)=>{
      const fields=el.querySelectorAll<HTMLSelectElement>(`select[aria-label="${label}"]`)
      expect(fields).toHaveLength(1)
      const field=fields[0]
      expect(Array.from(field.options).some(o=>o.value===value)).toBe(true)
      await act(async()=>{field.value=value;field.dispatchEvent(new Event("change",{bubbles:true}))})
      expect(field.value).toBe(value)
    }
    await select("live_service_link_order","order")
    await select("service_card_menu","menu")
    await click(button("live_service_apply_menu"))
    expect(el.querySelector('[role="alert"]')?.textContent).toBe("live_service_menu_error")
    await select("Main","item-b")
    await click(button("live_service_apply_menu"))
    expect(el.querySelector('[role="alert"]')).toBeNull()
    expect(el.textContent).toContain("live_service_planned · 24")
    expect(button("live_service_save")?.disabled).toBe(false)
    await click(button("live_service_save"))
    expect(state.mutate).toHaveBeenCalledTimes(1)
    const [,revision,command]=state.mutate.mock.calls[0]
    expect(revision).toBeNull();expect(command.action).toBe("create");expect(command.orderId).toBe("order")
    expect(command.draft.label).toBe("Table twelve");expect(command.draft.covers).toBe(12)
    expect(command.draft.tickets).toHaveLength(24)
    expect(command.draft.tickets.filter((t:ServiceTicket)=>t.recipeId==="beef")).toHaveLength(12)
    expect(command.draft.tickets.some((t:ServiceTicket)=>t.recipeId==="fish")).toBe(false)
    expect(el.querySelectorAll('[data-testid="live-service-ticket"]')).toHaveLength(24)
    const mark=(field:string)=>el.querySelector<HTMLButtonElement>(`[data-testid="live-service-time-${field}"] button`)||undefined
    await click(mark("arrivedAt"));await click(mark("seatedAt"))
    await click(button("live_service_state_called · 24"))
    await click(button("live_service_view_station"))
    expect(el.querySelectorAll('[data-testid="live-service-ticket"]')).toHaveLength(24)
    await click(button("live_service_view_cards"))
    await click(button("live_service_state_fire · 24"));await click(button("live_service_state_ready · 24"))
    await click(button("live_service_view_pass"))
    expect(el.querySelectorAll('[data-testid="live-service-ticket"]')).toHaveLength(24)
    await click(button("live_service_view_cards"))
    await click(button("live_service_state_sent · 24"));await click(button("live_service_state_delivered · 24"))
    expect(publicServiceProgress(state.cards[0])).toEqual({active:true,total:24,delivered:24})
    await click(button("live_service_display_open"));expect(state.display).toHaveBeenCalledOnce()
    await click(mark("departedAt"))
    expect(state.cards[0].arrivedAt).toBe(at);expect(state.cards[0].seatedAt).toBe(at);expect(state.cards[0].departedAt).toBe(at)
    await click(button("live_service_archive"))
    expect(el.querySelector('[data-testid="live-service-card"]')).toBeNull()
    expect(state.cards).toHaveLength(0)
  })
  it("shows one 12-cover card, calls 24 tickets, kitchen review blocks fire until explicit confirmation, stations/pass and delivery",async()=>{
    render();await click(Array.from(el.querySelectorAll("button")).find(x=>x.textContent?.includes("Table twelve")))
    expect(el.querySelectorAll('[data-testid="live-service-ticket"]')).toHaveLength(24)
    await click(button("live_service_state_called · 24"));expect(state.mutate.mock.calls[0][2].ids).toHaveLength(24)
    expect(button("live_service_state_fire · 24")).toBeUndefined();expect(button("live_service_state_fire · 23")).toBeTruthy()
    await click(button("live_service_confirm"));expect(button("live_service_state_fire · 24")).toBeTruthy()
    await click(button("live_service_state_fire · 24"));await click(button("live_service_state_ready · 24"));await click(button("live_service_view_pass"));expect(el.querySelectorAll('[data-testid="live-service-ticket"]')).toHaveLength(24)
    await click(button("live_service_view_station"));expect(el.querySelectorAll('[data-testid="live-service-ticket"]')).toHaveLength(24)
    await click(button("live_service_view_cards"));await click(button("live_service_state_sent · 24"));await click(button("live_service_state_delivered · 24"));expect(state.cards[0].tickets.every(x=>x.state==="delivered")).toBe(true)
    expect(state.mutate.mock.calls.every(c=>!JSON.stringify(c[2]).includes("payment"))).toBe(true)
    await click(button("live_service_display_open"));expect(state.display).toHaveBeenCalledTimes(1)
  })
  it("kitchen-only sees review and board but cannot add/edit, call or deliver; revoked scope hides private content",async()=>{
    state.cards=[{...state.cards[0],tickets:state.cards[0].tickets.map(x=>({...x,state:"called"}))}]
    render({orders:false,kitchen:true});expect(button("live_service_new")).toBeUndefined();await click(Array.from(el.querySelectorAll("button")).find(x=>x.textContent?.includes("Table twelve")))
    expect(button("live_service_edit")).toBeUndefined();expect(button("live_service_state_hold · 24")).toBeUndefined();expect(button("live_service_confirm")).toBeTruthy()
    state.error="scope";render({orders:false,kitchen:true});expect(el.textContent).not.toContain("Table twelve");expect(el.textContent).not.toContain("No nuts");expect(el.textContent).toContain("live_service_error_scope")
  })
})
