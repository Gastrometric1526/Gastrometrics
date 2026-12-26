import {beforeEach,describe,it,expect,vi} from "vitest"
const mock=vi.hoisted(()=>({user:null as any, presence:600,error:false,plan:"foodie",extra:0,businessCount:1,insert:vi.fn(),take:vi.fn(),release:vi.fn(),update:vi.fn()}))
vi.mock("@/lib/supabase/server",()=>({getSupabaseServerClient:()=>({
 auth:{getUser:async()=>({data:{user:mock.user},error:null}),updateUser:mock.update},
 from:(table:string)=>({select:()=>({eq:()=>table==="businesses"?Promise.resolve({count:mock.businessCount,error:null}):({maybeSingle:async()=>({data:table==="account_plans"?{plan_slug:mock.plan,extra_businesses:mock.extra,plan_expires_at:null}:{total_active_seconds:mock.presence},error:mock.error?{}:null})})})})
})}))
vi.mock("@/lib/services/cron-lock",()=>({supabaseLockClient:()=>({insertLock:mock.insert,takeExpiredLock:mock.take,releaseOwnedLock:mock.release})}))
vi.mock("@/lib/durable-rate-limit",()=>({hashLimitKey:(s:string)=>"hash:"+s}))
vi.mock("@/lib/rate-limit",()=>({checkRateLimit:()=>({allowed:true})}))
import {POST} from "./route"
const request=(data:unknown)=>new Request("http://localhost/api/account/contextual-guidance",{method:"POST",body:JSON.stringify(data)})
const claim=(id="ingredientes-06",user="account-a")=>({op:"claim",id,expectedUserId:user})
beforeEach(()=>{mock.user={id:"account-a",created_at:"2026-01-01",user_metadata:{}};mock.presence=600;mock.error=false;mock.plan="foodie";mock.extra=0;mock.businessCount=1;mock.insert.mockReset().mockResolvedValue("ok");mock.take.mockReset().mockResolvedValue(false);mock.release.mockReset().mockResolvedValue(undefined);mock.update.mockReset().mockImplementation(async({data})=>{mock.user={...mock.user,user_metadata:{...mock.user.user_metadata,...data}};return {data:{user:mock.user},error:null}})})
describe("account-scoped fail closed assistance reservation",()=>{
 it("no anonymous, cross-account or unexpected body accepted",async()=>{
  mock.user=null;expect((await POST(request(claim()))).status).toBe(401)
  mock.user={id:"account-a",created_at:"2026-01-01",user_metadata:{}}
  expect((await POST(request(claim("ingredientes-06","account-b")))).status).toBe(409)
  expect((await POST(request({...claim(),businessId:"not-needed"}))).status).toBe(400)
  expect(mock.insert).not.toHaveBeenCalled()
 })
 it("only eligible account claims; a shown ID cannot be repeated",async()=>{
  const first=await (await POST(request(claim()))).json();expect(first.ok).toBe(true)
  expect(mock.insert).toHaveBeenCalledTimes(2);expect(first.state.shown["ingredientes-06"]).toBe(first.shownAt)
  expect((await (await POST(request(claim()))).json()).ok).toBe(false)
  expect(mock.insert).toHaveBeenCalledTimes(2)
 })
 it("database errors, insufficient activity and cross-device lease contention stay quiet",async()=>{
  mock.presence=Number.NaN;expect((await (await POST(request(claim()))).json()).ok).toBe(false)
  mock.presence=599;expect((await (await POST(request(claim()))).json()).ok).toBe(false)
  mock.presence=600;mock.error=true;expect((await (await POST(request(claim()))).json()).ok).toBe(false)
  mock.error=false;mock.insert.mockResolvedValue("exists")
  expect((await (await POST(request(claim()))).json()).ok).toBe(false)
  expect(mock.update).not.toHaveBeenCalled()
 })
 it("requires three hours for referral and never claims a manual section",async()=>{
  expect((await (await POST(request(claim("invita-01")))).json()).ok).toBe(false)
  expect((await (await POST(request(claim("problemas-03")))).json()).ok).toBe(false)
  expect(mock.insert).not.toHaveBeenCalled()
 })
 it("existing all-off remains respected; preference set by the user only",async()=>{
  mock.user.user_metadata={gm_invites_off:{allOff:true}}
  expect((await (await POST(request(claim()))).json()).ok).toBe(false)
  const settings=await (await POST(request({op:"settings",expectedUserId:"account-a",preference:"auto"}))).json()
  expect(settings.ok).toBe(true);expect(mock.user.user_metadata.gm_invites_off.allOff).toBe(false)
 })
})

it("never authorizes an unwired proposed trigger",async()=>{
 expect((await (await POST(request(claim("salon-03")))).json()).ok).toBe(false)
 expect(mock.insert).not.toHaveBeenCalled()
})
it("mutations fail closed if another device holds the short lease and release only their own lease",async()=>{
 mock.insert.mockResolvedValue("exists")
 const blocked=await POST(request({op:"settings",expectedUserId:"account-a",preference:"off"}))
 expect(blocked.status).toBe(409);expect((await blocked.json()).retryable).toBe(true)
 expect(mock.update).not.toHaveBeenCalled();expect(mock.release).not.toHaveBeenCalled()
 mock.insert.mockResolvedValue("ok")
 const saved=await POST(request({op:"settings",expectedUserId:"account-a",preference:"off"}))
 expect((await saved.json()).ok).toBe(true)
 expect(mock.release).toHaveBeenCalledWith("hash:contextual-guidance:mutation:account-a",expect.any(String),expect.any(String))
})

it("never reserves a new-business suggestion for Foodie or a full paid account",async()=>{
 mock.presence=10800;mock.extra=8
 expect((await (await POST(request(claim("cuenta-03")))).json()).ok).toBe(false)
 mock.extra=0;mock.plan="home-cook"
 expect((await (await POST(request(claim("cuenta-03")))).json()).ok).toBe(false)
 expect(mock.insert).not.toHaveBeenCalled()
 mock.plan="sous-chef"
 expect((await (await POST(request(claim("cuenta-03")))).json()).ok).toBe(true)
})
