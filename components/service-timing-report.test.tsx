import {act} from "react"
import {createRoot,type Root} from "react-dom/client"
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest"
import translations from "@/lib/i18n/all-translations"
import {toIsoDate} from "@/lib/date-format"
import type {TimingCard} from "@/lib/service-timing-report"
const io=vi.hoisted(()=>({fetch:vi.fn()}))
vi.mock("@/lib/storage/live-service",()=>({fetchServiceTimingCards:io.fetch,LiveServiceError:class extends Error{constructor(public reason:string){super(reason)}}}))
vi.mock("@/lib/plan-access",()=>({hasActiveMembership:()=>false,hasFeatureAccess:()=>true}))
vi.mock("@/contexts/language-context",()=>({useLanguage:()=>({language:"es",t:(key:string)=>(translations.es as Record<string,string>)[key]??key})}))
import {ServiceTimingReport} from "./service-timing-report"
const date=toIsoDate(new Date())
const at=(n:number)=>new Date(date+"T12:"+String(n).padStart(2,"0")+":00Z").toISOString()
const fixture:TimingCard={id:"1",mode:"restaurant",date,arrivedAt:at(1),seatedAt:at(2),departedAt:at(20),tickets:[{id:"ticket",seat:1,course:1, dish:"Sopa de prueba",recipeId:"recipe",menuId:"menu",menuLabel:"Degustación",station:"Calientes",state:"delivered", events:["hold","called","fire","ready","sent","delivered"].map((state,i)=>({state:state as TimingCard["tickets"][number]["state"],at:at(2+i*2)}))}]}
let root:Root,div:HTMLDivElement
beforeEach(()=>{(globalThis as unknown as {IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;io.fetch.mockReset();div=document.body.appendChild(document.createElement("div"));root=createRoot(div)})
afterEach(()=>{act(()=>root.unmount());div.remove()})
describe("timing report interactive rendering",()=>{
 it("renders real intervals by menu and filters without changing card durations",async()=>{
  io.fetch.mockResolvedValue([fixture])
  await act(async()=>root.render(<ServiceTimingReport userId="owner" businessId="main"/>))
  expect(div.textContent).toContain("Degustación")
  expect(div.textContent).toContain("Sopa de prueba")
  expect(div.textContent).toContain("Fuegos registrados por día")
  const filter=div.querySelector<HTMLSelectElement>("#timing-dish")!
  await act(async()=>{filter.value=JSON.stringify(["recipe","recipe"]);filter.dispatchEvent(new Event("change",{bubbles:true}))})
  expect(div.textContent).toContain("Los tiempos de mesa y entre pasos requieren la mesa completa")
  expect(div.textContent).not.toContain("Llegada → primera entrega")
 })
 it("distinguishes no observations from read error",async()=>{
  io.fetch.mockResolvedValue([])
  await act(async()=>root.render(<ServiceTimingReport userId="owner" businessId="main"/>))
  expect(div.textContent).toContain("No hay intervalos registrados válidos")
  await act(async()=>root.unmount());div.replaceChildren();root=createRoot(div)
  io.fetch.mockRejectedValue(new Error("network"))
  await act(async()=>root.render(<ServiceTimingReport userId="owner" businessId="main"/>))
  expect(div.textContent).toContain("No se pudieron consultar")
  expect(div.textContent).not.toContain("No hay intervalos registrados válidos")
 })
})
