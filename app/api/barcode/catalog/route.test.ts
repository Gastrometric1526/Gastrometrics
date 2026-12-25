import {describe,it,expect,vi,beforeEach} from "vitest"
const mock=vi.hoisted(()=>({getUser:vi.fn(),rpc:vi.fn()}))
vi.mock("@/lib/supabase/server",()=>({getSupabaseServerClient:()=>({auth:{getUser:mock.getUser},rpc:mock.rpc})}))
import {POST} from "./route"
const request=(body:unknown)=>new Request("http://local/api/barcode/catalog",{method:"POST",body:JSON.stringify(body)})
describe("barcode catalog route",()=>{
 beforeEach(()=>{vi.clearAllMocks();mock.getUser.mockResolvedValue({data:{user:{id:"owner"}}});mock.rpc.mockResolvedValue({data:{status:"unknown",matches:[]},error:null})})
 it("requires a real session and mandatory explicit tenant scope",async()=>{
  mock.getUser.mockResolvedValueOnce({data:{user:null}})
  expect((await POST(request({op:"resolve",context:"ingredients",businessId:null}))).status).toBe(401)
  expect((await POST(request({op:"resolve",context:"ingredients"}))).status).toBe(400)
  expect(mock.rpc).not.toHaveBeenCalled()
 })
 it("uses only the authenticated RPC and no-store",async()=>{
  const body={op:"resolve",businessId:"business",context:"inventory",identity:{kind:"gtin",canonical:"04006381333931"}}
  const res=await POST(request(body))
  expect(res.status).toBe(200);expect(res.headers.get("Cache-Control")).toBe("no-store")
  expect(mock.rpc).toHaveBeenCalledWith("barcode_catalog",{p_request:body})
 })
 it.each([["42501","anything",403,"barcode_forbidden"],["23505","secret detail",409,"barcode_conflict"],["PGRST202","missing",503,"barcode_unavailable"],["22P02","bad UUID",400,"barcode_invalid_request"]])("maps database error without leaking raw details",async(code,message,status,error)=>{
  mock.rpc.mockResolvedValue({data:null,error:{code,message}})
  const res=await POST(request({op:"resolve",context:"ingredients",businessId:null}))
  expect(res.status).toBe(status);expect(await res.json()).toEqual({error})
 })
})
