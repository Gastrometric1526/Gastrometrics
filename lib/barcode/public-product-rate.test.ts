import {describe,expect,it,vi} from "vitest"
const mock=vi.hoisted(()=>({rpc:vi.fn(),limit:vi.fn()}))
vi.mock("@/lib/supabase/admin",()=>({getSupabaseAdminClient:()=>({rpc:mock.rpc})}))
vi.mock("@/lib/durable-rate-limit",()=>({hashLimitKey:()=> "hashed"}))
vi.mock("@/lib/rate-limit",()=>({checkRateLimit:mock.limit}))
import {reservePublicLookup} from "./public-product-rate"
describe("shared provider quota",()=>{
 it("fails closed when the private shared limiter is missing or above quota",async()=>{
  mock.limit.mockReturnValue({allowed:true})
  mock.rpc.mockResolvedValueOnce({data:null,error:{message:"migration absent"}})
  expect(await reservePublicLookup("actor")).toBe(false)
  mock.rpc.mockResolvedValueOnce({data:60,error:null})
  expect(await reservePublicLookup("actor")).toBe(false)
  mock.rpc.mockResolvedValue({data:0,error:null})
  expect(await reservePublicLookup("actor")).toBe(true)
  expect(mock.rpc).toHaveBeenLastCalledWith("security_rate_limit",{p_key:"hashed",p_max:8,p_window_seconds:60,p_lock_seconds:60,p_count:true})
 })
})
