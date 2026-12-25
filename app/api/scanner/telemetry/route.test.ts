import {beforeEach,describe,expect,it,vi} from "vitest"
import {POST} from "./route"
const m=vi.hoisted(()=>({user:{id:"actor"} as {id:string}|null,rpc:vi.fn(async()=>({data:true,error:null}))}))
vi.mock("@/lib/supabase/server",()=>({getSupabaseServerClient:()=>({auth:{getUser:async()=>({data:{user:m.user},error:null})},rpc:m.rpc})}))
const request=(data:unknown)=>new Request("https://test.local/api/scanner/telemetry",{method:"POST",headers:{"user-agent":"Chrome/120 raw device private"},body:JSON.stringify(data)})
const valid={businessId:"branch",context:"inventory",method:"camera",outcome:"read",count:2,durationMs:90}
beforeEach(()=>{m.user={id:"actor"};m.rpc.mockClear()})
describe("scanner telemetry API",()=>{
 it("requires authenticated actor and refuses arbitrary raw data",async()=>{
  m.user=null
  expect((await POST(request(valid))).status).toBe(401)
  m.user={id:"actor"}
  expect((await POST(request({...valid,barcode:"private"}))).status).toBe(400)
  expect(m.rpc).not.toHaveBeenCalled()
 })
 it("passes only scoped typed diagnostic values, never actor supplied plan or UA",async()=>{
  const r=await POST(request(valid));expect(r.status).toBe(200)
  expect(r.headers.get("Cache-Control")).toBe("private, no-store")
  expect(m.rpc).toHaveBeenCalledWith("scanner_metric_record",{p_business:"branch",p_context:"inventory",p_method:"camera",p_outcome:"read",p_count:2,p_duration:90,p_error:"none",p_browser:"chrome"})
 })
})
