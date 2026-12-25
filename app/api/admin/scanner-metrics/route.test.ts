import {beforeEach,describe,expect,it,vi} from "vitest"
import {GET} from "./route"
const m=vi.hoisted(()=>({allowed:true,rpc:vi.fn()}))
vi.mock("@/lib/admin-auth",()=>({hasAdminSession:async()=>m.allowed}))
vi.mock("@/lib/supabase/admin",()=>({getSupabaseAdminClient:()=>({rpc:m.rpc})}))
beforeEach(()=>{m.allowed=true;m.rpc.mockReset()})
describe("scanner admin privacy",()=>{
 it("denies without admin session",async()=>{
  m.allowed=false;expect((await GET()).status).toBe(401);expect(m.rpc).not.toHaveBeenCalled()
 })
 it("returns only aggregate whitelist and no raw identifiers even if RPC response has extra fields",async()=>{
  m.rpc.mockResolvedValue({data:{windowDays:30,events:1,items:1,workspaces:1,confirmedWorkspaces:0,readEvents:1,confirmedEvents:0,rejectedEvents:0,duplicateEvents:0,errorEvents:0,durationAvgMs:90,breakdown:[],actor_id:"private",barcode:"private",photo:"private"},error:null})
  const response=await GET();expect(response.status).toBe(200)
  expect(response.headers.get("Cache-Control")).toBe("private, no-store")
  expect(await response.text()).not.toContain("private")
  expect(m.rpc).toHaveBeenCalledWith("scanner_metric_summary",{p_days:30})
 })
 it("unavailable migration is not a fabricated zero",async()=>{
  m.rpc.mockResolvedValue({data:null,error:{code:"missing"}});expect((await GET()).status).toBe(503)
 })
})
