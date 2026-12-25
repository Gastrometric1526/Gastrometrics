import {describe,it,expect,vi,beforeEach} from "vitest"
import type {SalesImport} from "@/types/sales-import"
import {priorPosFacts} from "./pos-proof"
const setup=vi.hoisted(()=>({user:"owner",after:"owner",count:0 as number|null,queryError:false,member:false,entitled:true,scopeOwner:"owner",queries:[] as unknown[]}))
vi.mock("@/lib/plan-access",()=>({hasActiveMembership:()=>setup.member,hasFeatureAccess:()=>setup.entitled}))
vi.mock("@/lib/storage/businesses",()=>({getBusinessById:()=>({ownerId:setup.scopeOwner})}))
vi.mock("@/lib/supabase/client",()=>({getSupabaseBrowserClient:()=>{
 const q={eq:(...args:unknown[])=>{setup.queries.push(args);return q},is:(...args:unknown[])=>{setup.queries.push(args);return q},then:(resolve:(x:unknown)=>unknown)=>Promise.resolve(resolve({count:setup.count,error:setup.queryError?{}:null}))}
 return {auth:{getUser:async()=>({data:{user:{id:setup.user}},error:null}),getSession:async()=>({data:{session:{user:{id:setup.after}}},error:null})},from:()=>({select:(...args:unknown[])=>{setup.queries.push(args);return q}})}
}}))
import {verifyPosIdle} from "./pos-idle"
const record=(o:Partial<SalesImport>={})=>({id:"s",source:"manual",periodEnd:"2026-12-24",tickets:[{id:"pos-order-1",pos:true,payment:"card"}],lines:[{ticketId:"pos-order-1",revenue:10,quantity:1}],...o}) as SalesImport
describe("POS advice proof",()=>{
 it("a genuinely linked prior-day POS ticket is counted once",()=>{
  expect(priorPosFacts([record(),record()],"2026-12-25")).toEqual({count:1,paid:true,kitchenUsed:false})
 })
 it("today, missing dates, spreadsheet, unmatched/zero revenue and ordinary tickets are not evidence",()=>{
  expect(priorPosFacts([record({periodEnd:"2026-12-25"}),record({periodEnd:null}),record({source:"pos_import"}),record({lines:[]}),record({periodEnd:"bad"})],"2026-12-25").count).toBe(0)
  expect(priorPosFacts([record({tickets:[{id:"manual-ticket"} as any]})],"2026-12-25").count).toBe(0)
  expect(priorPosFacts([record({lines:[{ticketId:"pos-order-1",revenue:0,quantity:1} as any]})],"2026-12-25").count).toBe(0)
 })
 beforeEach(()=>{Object.assign(setup,{user:"owner",after:"owner",count:0,queryError:false,member:false,entitled:true,scopeOwner:"owner",queries:[]});vi.spyOn(navigator,"onLine","get").mockReturnValue(true)})
 it("requires explicit POS marker and distinguishes actual payment and kitchen use",()=>{
  expect(priorPosFacts([record({tickets:[{id:"pos-order-1",pos:false} as any]})],"2026-12-25").count).toBe(0)
  expect(priorPosFacts([record({tickets:[{id:"pos-order-1",pos:true,payments:[{method:"credit",amount:10}],kitchenMinutes:4} as any]})],"2026-12-25")).toEqual({count:1,paid:false,kitchenUsed:true})
 })
 it("only exact owner scope, count/head query and zero outstanding order records",async()=>{
  expect(await verifyPosIdle("owner","main")).toBe(true)
  expect(setup.queries).toContainEqual(["id",{count:"exact",head:true}])
  expect(setup.queries).toContainEqual(["business_id",null])
  expect(setup.queries).toContainEqual(["owner_id","owner"])
  setup.queries=[]
  expect(await verifyPosIdle("owner","business-a")).toBe(true)
  expect(setup.queries).toContainEqual(["business_id","business-a"])
 })
 it("any open order, missing count, failed query, account/scope change, plan or member status suppresses",async()=>{
  setup.count=1;expect(await verifyPosIdle("owner","main")).toBe(false)
  setup.count=null;expect(await verifyPosIdle("owner","main")).toBe(false)
  setup.count=0;setup.queryError=true;expect(await verifyPosIdle("owner","main")).toBe(false)
  setup.queryError=false;setup.after="other";expect(await verifyPosIdle("owner","main")).toBe(false)
  setup.after="owner";setup.scopeOwner="other";expect(await verifyPosIdle("owner","business-a")).toBe(false)
  setup.scopeOwner="owner";setup.member=true;expect(await verifyPosIdle("owner","main")).toBe(false)
  setup.member=false;setup.entitled=false;expect(await verifyPosIdle("owner","main")).toBe(false)
 })
})
