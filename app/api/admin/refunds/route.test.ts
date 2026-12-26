import {beforeEach,describe,expect,it,vi} from "vitest"
const mock=vi.hoisted(()=>({identity:vi.fn(),member:vi.fn(),list:vi.fn(),resolve:vi.fn(),enabled:vi.fn()}))
vi.mock("@/lib/admin-auth",()=>({getAdminIdentity:mock.identity}))
vi.mock("@/lib/admin/members-server",()=>({getAdminMember:mock.member}))
vi.mock("@/lib/services/refunds",()=>({listRefundRequests:mock.list,resolveRefund:mock.resolve}))
vi.mock("@/lib/services/refund-reconciliation",()=>({refundResolutionEnabled:mock.enabled}))
import {GET,POST} from "./route"
const id="11111111-1111-1111-1111-111111111111",owner="owner@example.test"
const post=(body:unknown,contentType="application/json")=>POST(new Request("http://localhost/api/admin/refunds",{method:"POST",headers:{"Content-Type":contentType},body:JSON.stringify(body)}))
beforeEach(()=>{
  vi.resetAllMocks();mock.identity.mockResolvedValue({kind:"account",email:owner});mock.member.mockResolvedValue({ready:true,member:{role:"owner",status:"active"}})
  mock.list.mockResolvedValue({ready:true,rows:[]});mock.enabled.mockReturnValue(false)
  mock.resolve.mockResolvedValue({ok:true,row:{id,status:"refunded_full"}})
})
describe("refund administration is attributable to a currently active owner",()=>{
  it("rejects unauthenticated access",async()=>{
    mock.identity.mockResolvedValue(null);expect((await GET()).status).toBe(401);expect((await post({id,action:"full"})).status).toBe(401);expect(mock.resolve).not.toHaveBeenCalled()
  })
  it("emergency code can read but cannot resolve or reject",async()=>{
    mock.identity.mockResolvedValue({kind:"code"});mock.enabled.mockReturnValue(true)
    const response=await GET();expect(response.headers.get("cache-control")).toBe("private, no-store");expect(await response.json()).toMatchObject({canResolve:false,moneyEnabled:true})
    for(const action of ["full","partial","credit","reject"])expect((await post({id,action})).status).toBe(403)
    expect(mock.resolve).not.toHaveBeenCalled();expect(mock.member).not.toHaveBeenCalled()
  })
  it.each([{ready:false,member:null},{ready:true,member:{role:"admin",status:"active"}},{ready:true,member:{role:"owner",status:"invited"}},{ready:true,member:{role:"owner",status:"pending"}}])("fails closed for missing, inactive or non-owner membership",async membership=>{
    mock.member.mockResolvedValue(membership);mock.enabled.mockReturnValue(true);expect(await (await GET()).json()).toMatchObject({canResolve:false});expect((await post({id,action:"full"})).status).toBe(403);expect(mock.resolve).not.toHaveBeenCalled()
  })
  it("validates format, identity and verified money gate",async()=>{
    expect((await post({id,action:"full"},"text/plain")).status).toBe(415)
    for(const bad of [null,[],"fixture",{id:"-".repeat(36),action:"full"},{id,action:"other"}])expect((await post(bad)).status).toBe(400)
    expect((await post({id,action:"full"})).status).toBe(503);expect(mock.resolve).not.toHaveBeenCalled()
    expect(await (await GET()).json()).toMatchObject({canResolve:true,moneyEnabled:false})
  })
  it("uses signed active owner email and never caller-supplied actor",async()=>{
    mock.enabled.mockReturnValue(true);const r=await post({id,action:"partial",amountCents:100,note:"fixture",by:"attacker@example.test"})
    expect(r.status).toBe(200);expect(mock.resolve).toHaveBeenCalledExactlyOnceWith(id,"partial",{amountCents:100,note:"fixture",by:owner})
  })
})
