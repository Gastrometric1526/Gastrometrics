import {describe,it,expect,vi,beforeEach} from "vitest"
const io=vi.hoisted(()=>({user:"owner",grant:true,pages:[] as unknown[][],rpc:vi.fn(),from:vi.fn(),filters:[] as unknown[][]}))
vi.mock("@/lib/supabase/client",()=>({getSupabaseBrowserClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:io.user},access_token:"test-token"}},error:null})}})}))
vi.mock("@/lib/supabase/env",()=>({requireSupabaseEnv:()=>({url:"http://localhost:54321",anonKey:"test"})}))
vi.mock("@supabase/supabase-js",()=>({createClient:()=>({rpc:io.rpc,from:io.from})}))
import {fetchServiceTimingCards} from "./live-service"
const range={from:"2026-12-01",to:"2026-12-31"},scope={userId:"owner",businessId:"main",active:()=>true}
const row=(id:string)=>({id,date:"2026-12-02",mode:"restaurant",arrivedAt:null,seatedAt:null,departedAt:null,tickets:[]})
beforeEach(()=>{
 io.user="owner";io.grant=true;io.pages=[];io.filters=[]
 io.rpc.mockReset().mockImplementation(async()=>({data:io.grant,error:null}))
 io.from.mockReset().mockImplementation(()=>{const q:Record<string,unknown>={};for(const name of ["select","eq","is","gte","lte","gt","order"])q[name]=(...args:unknown[])=>{io.filters.push([name,...args]);return q};q.limit=async()=>({data:io.pages.shift()??[],error:null});return q})
})
describe("historical timing read scope",()=>{
 it("checks plan/owner before and after, constrains business/date and walks all pages",async()=>{
  io.pages=[[row("a")],[row("b")],[]]
  const cards=await fetchServiceTimingCards(scope,range)
  expect(cards.map(c=>c.id)).toEqual(["a","b"])
  expect(io.rpc).toHaveBeenCalledTimes(2)
  expect(io.rpc).toHaveBeenCalledWith("live_service_access",{b:null,o:"owner",permission:"read"})
  expect(io.filters).toContainEqual(["eq","owner_id","owner"])
  expect(io.filters).toContainEqual(["is","business_id",null])
  expect(io.filters).toContainEqual(["gte","data->>date",range.from])
  expect(io.filters).toContainEqual(["lte","data->>date",range.to])
  expect(io.filters).toContainEqual(["gt","id","a"])
  expect(io.filters).toContainEqual(["gt","id","b"])
 })
 it("rejects unauthorized before reading and changed account",async()=>{
  io.grant=false
  await expect(fetchServiceTimingCards(scope,range)).rejects.toMatchObject({reason:"denied"})
  expect(io.from).not.toHaveBeenCalled()
  io.grant=true;io.user="other"
  await expect(fetchServiceTimingCards(scope,range)).rejects.toMatchObject({reason:"scope"})
 })
 it("fails closed on duplicate or unexpected out of range rows",async()=>{
  io.pages=[[row("a")],[row("a")]]
  await expect(fetchServiceTimingCards(scope,range)).rejects.toMatchObject({reason:"load"})
  io.pages=[[{...row("a"),date:"2026-11-30"}]]
  await expect(fetchServiceTimingCards(scope,range)).rejects.toMatchObject({reason:"load"})
 })
})
