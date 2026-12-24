import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { LiveServiceCard, ServiceCommand, ServiceTicket } from "@/lib/live-service"
import { randomUUID } from "node:crypto"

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
  state.mutate.mockImplementation(async(id:string,revision:number,cmd:ServiceCommand)=>{
    const card=state.cards.find(c=>c.id===id)!;expect(revision).toBe(card.revision)
    let next=card
    if(cmd.action==="advance")next={...card,revision:card.revision+1,tickets:card.tickets.map(x=>cmd.ids.includes(x.id)?{...x,state:cmd.state,events:[...x.events,{state:cmd.state,at,by:"owner"}]}:x)}
    if(cmd.action==="confirm")next={...card,revision:card.revision+1,tickets:card.tickets.map(x=>cmd.ids.includes(x.id)?{...x,confirmedAt:at,confirmedBy:"cook"}:x)}
    state.cards=[next];publish();return next
  })
})
afterEach(()=>{act(()=>root.unmount());el.remove()})
describe("actual live service panel",()=>{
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
