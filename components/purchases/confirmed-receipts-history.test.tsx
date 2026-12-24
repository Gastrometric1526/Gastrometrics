import {act} from "react"
import {createRoot} from "react-dom/client"
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest"
import {ConfirmedReceiptsHistory,remainingReceiptQuantity} from "./confirmed-receipts-history"
import type {Ingredient} from "@/types/ingredient"
const state=vi.hoisted(()=>({allowed:true,receipt:{id:"r",order_id:null,currency:"DKK",reference:"SYNTHETIC",confirmed_at:"2026-12-24T10:00:00Z",stock_applied:true,lines:[{ingredientId:"i",unit:"kilogramos",quantity:5,unitCost:null}]},returns:[] as any[],from:vi.fn(),eq:vi.fn(),is:vi.fn(),commit:vi.fn(),scope:vi.fn()}))
vi.mock("@/contexts/language-context",()=>({useLanguage:()=>({t:(k:string)=>k,language:"en"})}))
vi.mock("@/contexts/auth-context",()=>({useAuth:()=>({user:{id:"owner"}})}))
vi.mock("@/lib/plan-access",()=>({hasFeatureAccess:()=>state.allowed,hasPart:()=>state.allowed,useFeatureAccess:()=>state.allowed,usePart:()=>state.allowed}))
vi.mock("@/lib/storage/purchase-receipts",()=>({beginReceiptScope:state.scope,returnPurchaseReceipt:state.commit}))
vi.mock("@/lib/supabase/client",()=>({getSupabaseBrowserClient:()=>({auth:{getUser:async()=>({data:{user:{id:"owner"}},error:null})},from:(name:string)=>{
 state.from(name)
 const q:any={select:()=>q,is:(...a:any[])=>{state.is(...a);return q},eq:(...a:any[])=>{state.eq(...a);return q},order:()=>q,gt:()=>{q.after=true;return q},limit:async()=>({data:q.after?[]:name==="purchase_receipt_operations"?[state.receipt]:state.returns,error:null})}
 return q
}})}))
vi.mock("@/components/ui/numeric-input",()=>({NumericInput:({onChange,disabled}:any)=><button disabled={disabled} onClick={()=>onChange(2)}>test quantity</button>}))
let container:HTMLDivElement,root:ReturnType<typeof createRoot>
beforeEach(()=>{state.allowed=true;state.returns=[];state.from.mockClear();state.eq.mockClear();state.is.mockClear();state.scope.mockReset().mockResolvedValue({userId:"owner",businessId:"main",epoch:"epoch"});state.commit.mockReset();container=document.createElement("div");document.body.append(container);root=createRoot(container)})
afterEach(()=>{act(()=>root.unmount());container.remove()})
const ingredients=[{id:"i",name:"Flour"}] as Ingredient[]
const draw=(businessId="main")=>act(async()=>root.render(<ConfirmedReceiptsHistory businessId={businessId} ingredients={ingredients}/>))
const click=async(label:string)=>{const b=[...container.querySelectorAll("button")].find(b=>b.textContent?.includes(label))!;expect(b).toBeTruthy();await act(async()=>b.click())}
describe("standalone receipt history",()=>{
 it("hides and never fetches when permission is absent",async()=>{state.allowed=false;await draw();expect(container.textContent).toBe("");expect(state.from).not.toHaveBeenCalled()})
 it("loads only selected main owner with explicit standalone filter and pending price",async()=>{
  await draw();expect(state.from).not.toHaveBeenCalled();await click("receipt_history_title")
  expect(state.is).toHaveBeenCalledWith("order_id",null);expect(state.is).toHaveBeenCalledWith("business_id",null);expect(state.eq).toHaveBeenCalledWith("owner_id","owner")
  expect(container.textContent).toContain("SYNTHETIC");expect(container.textContent).toContain("Price pending");expect(container.textContent).not.toContain("0 DKK")
  state.allowed=false;await draw();expect(container.textContent).toBe("")
 })
 it("retries uncertainty with immutable operation ID and payload, no second return draft",async()=>{
  state.commit.mockResolvedValueOnce({status:"uncertain",reason:"receipt_network"}).mockResolvedValueOnce({status:"confirmed",receipt:{}})
  await draw();await click("receipt_history_title");await click("return_confirm");await click("test quantity");await click("return_confirm")
  expect(state.commit).toHaveBeenCalledTimes(1);const request=state.commit.mock.calls[0][0]
  expect(request).toMatchObject({receiptId:"r",lines:[{lineIndex:0,quantity:2}],scope:{userId:"owner",businessId:"main",epoch:"epoch"}})
  expect(container.textContent).toContain("receipt_history_uncertain")
  expect([...container.querySelectorAll("button")].find(b=>b.textContent==="common_cancel")?.disabled).toBe(true)
  await click("admin_ui_retry");expect(state.commit).toHaveBeenCalledTimes(2);expect(state.commit.mock.calls[1][0]).toEqual(request)
  expect(container.textContent).toContain("return_toast_title")
 })
 it("preserves exact line remaining quantity and deduplicates replayed history",()=>{
  const ret={id:"a",receipt_id:"r",order_id:null,currency:"DKK",confirmed_at:"2026-12-24",stock_applied:true,lines:[{lineIndex:0,ingredientId:"i",unit:"kilogramos",quantity:2,unitCost:null,landedUnitCost:null}]}
  expect(remainingReceiptQuantity(state.receipt,0,[ret,ret])).toBe(3)
 })
})
