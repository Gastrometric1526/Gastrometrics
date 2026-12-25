import {act} from "react"
import {createRoot} from "react-dom/client"
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest"
import {ConfirmedReceiptReportCard} from "./confirmed-receipt-report-card"
import type {Ingredient} from "@/types/ingredient"
const state=vi.hoisted(()=>({allowed:true,rows:[] as any[],from:vi.fn(),eq:vi.fn(),is:vi.fn()}))
vi.mock("@/contexts/language-context",()=>({useLanguage:()=>({t:(k:string)=>k,language:"en"})}))
vi.mock("@/contexts/auth-context",()=>({useAuth:()=>({user:{id:"owner"}})}))
vi.mock("@/lib/plan-access",()=>({hasFeatureAccess:()=>state.allowed,hasPart:()=>state.allowed,useFeatureAccess:()=>state.allowed,usePart:()=>state.allowed}))
vi.mock("@/lib/supabase/client",()=>({getSupabaseBrowserClient:()=>({from:(name:string)=>{
 state.from(name)
 const q:any={select:()=>q,gte:()=>q,lte:()=>q,is:(...a:any[])=>{state.is(...a);return q},eq:(...a:any[])=>{state.eq(...a);return q},order:()=>q,gt:()=>{q.after=true;return q},limit:async()=>({data:q.after?[]:state.rows,error:null})}
 return q
}})}))
let container:HTMLDivElement,root:ReturnType<typeof createRoot>
beforeEach(()=>{state.allowed=true;state.from.mockClear();state.eq.mockClear();state.is.mockClear();container=document.createElement("div");document.body.append(container);root=createRoot(container)})
afterEach(()=>{act(()=>root.unmount());container.remove()})
const ingredients=[{id:"ing",name:"Synthetic ingredient"}] as Ingredient[]
const draw=(businessId="biz")=>act(async()=>root.render(<ConfirmedReceiptReportCard businessId={businessId} ingredients={ingredients}/>))
describe("receipt report card entry",()=>{
 it("never fetches or displays financial receipt data without both grants",async()=>{
  state.allowed=false;await draw();expect(state.from).not.toHaveBeenCalled();expect(container.textContent).toBe("")
 })
 it("uses only the selected business and renders coverage, price comparison and known standalone amount",async()=>{
  state.rows=[
    {id:"1",order_id:"po",currency:"USD",confirmed_at:"2026-12-24T10:00:00Z",stock_applied:true,lines:[{ingredientId:"ing",unit:"kilogramos",quantity:2,unitCost:7,supplierId:"a"}]},
    {id:"2",order_id:null,currency:"USD",confirmed_at:"2026-12-24T10:00:00Z",stock_applied:true,lines:[{ingredientId:"ing",unit:"kilogramos",quantity:3,unitCost:8,supplierId:"b"},{ingredientId:"ing",unit:"kilogramos",quantity:1,unitCost:null}]}
  ]
  await draw()
  expect(state.eq).toHaveBeenCalledWith("business_id","biz")
  expect(container.textContent).toContain("receipt_report_incomplete")
  expect(container.textContent).toContain("24.00 USD")
  expect(container.textContent).not.toContain("38.00 USD")
  expect(container.textContent).toContain("Synthetic ingredient")
  expect(container.textContent).toContain("receipt_report_variance")
  state.allowed=false;await draw();expect(container.textContent).toBe("")
 })
 it("main requires personal owner scope; loaded empty is explicit",async()=>{
  state.rows=[];await draw("main")
  expect(state.is).toHaveBeenCalledWith("business_id",null)
  expect(state.eq).toHaveBeenCalledWith("owner_id","owner")
  expect(container.textContent).toContain("receipt_report_empty")
 })
})
