import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
const mock = vi.hoisted(() => ({ getUser: vi.fn(), admin: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ getSupabaseServerClient: () => ({ auth: { getUser: mock.getUser } }) }))
vi.mock("@/lib/supabase/admin", () => ({ getSupabaseAdminClient: mock.admin }))
import { GET, POST } from "./route"
const request = (confirmEmail = "owner@example.test", extra = {}) => new Request("http://localhost/api/account/wipe-content", { method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({confirmEmail,action:"wipe",accountId:"other-account",...extra}) })
beforeEach(()=>{vi.resetAllMocks();vi.stubEnv("VERIFIED_WORKSPACE_RECOVERY","false");vi.stubEnv("VERIFIED_ADMIN_WORKSPACE_RESTORE","false");mock.getUser.mockResolvedValue({data:{user:{id:"owner",email:"owner@example.test"}}})})
afterEach(()=>vi.unstubAllEnvs())
const enabled=()=>{vi.stubEnv("VERIFIED_WORKSPACE_RECOVERY","true");vi.stubEnv("VERIFIED_ADMIN_WORKSPACE_RESTORE","true")}
describe("confirmed account owner wipe / support-only restore",()=>{
  it("denies unauthenticated and email mismatch without an RPC",async()=>{
    expect((await POST(request("wrong@example.test"))).status).toBe(400)
    mock.getUser.mockResolvedValue({data:{user:null}})
    expect((await POST(request())).status).toBe(401)
    expect((await GET()).status).toBe(401)
    expect(mock.admin).not.toHaveBeenCalled()
  })
  it.each([["false","true"],["true","false"],["false","false"]])("requires both gates",async(a,b)=>{
    vi.stubEnv("VERIFIED_WORKSPACE_RECOVERY",a);vi.stubEnv("VERIFIED_ADMIN_WORKSPACE_RESTORE",b)
    expect((await POST(request())).status).toBe(503)
    expect(await (await GET()).json()).toEqual({enabled:false})
    expect(mock.admin).not.toHaveBeenCalled()
  })
  it.each(["restore","",null,"unknown"])("rejects every non-wipe action",async(action)=>{
    enabled();const response=await POST(request("owner@example.test",{action,recoveryId:"11111111-1111-1111-1111-111111111111"}))
    expect(response.status).toBe(400);expect(await response.json()).toMatchObject({code:"support_restore_only"});expect(mock.admin).not.toHaveBeenCalled()
  })
  it("uses only authenticated account/email, never user-supplied target or returned point ID",async()=>{
    enabled();const rpc=vi.fn().mockResolvedValue({data:"synthetic-point",error:null});mock.admin.mockReturnValue({rpc})
    const response=await POST(request(" OWNER@example.test ",{actor:"other",recoveryId:"fake",force:true}))
    expect(await response.json()).toEqual({ok:true})
    expect(rpc).toHaveBeenCalledExactlyOnceWith("workspace_wipe_from_settings_verified",{p_account:"owner",p_confirm_email:"owner@example.test"})
  })
  it("never reports success on failed RPC",async()=>{
    enabled();mock.admin.mockReturnValue({rpc:vi.fn().mockResolvedValue({data:null,error:{code:"23505"}})})
    expect((await POST(request())).status).toBe(409)
  })
  it("reports only safe owner status, does not expose a snapshot or legacy ID",async()=>{
    enabled();const rpc=vi.fn().mockResolvedValue({data:{canWipe:false,pending:true,expiresAt:"2027-01-09T00:00:00Z",id:"private",payload:"private"},error:null});mock.admin.mockReturnValue({rpc})
    const response=await GET();expect(response.headers.get("cache-control")).toBe("private, no-store")
    expect(await response.json()).toEqual({enabled:true,canWipe:false,pending:true,expiresAt:"2027-01-09T00:00:00Z"})
    expect(rpc).toHaveBeenCalledExactlyOnceWith("workspace_settings_recovery_status",{p_account:"owner"})
  })
  it("fails closed when migration is missing or status is malformed",async()=>{
    enabled();const rpc=vi.fn().mockResolvedValueOnce({data:null,error:"missing RPC"}).mockResolvedValueOnce({data:{canWipe:true,pending:true,expiresAt:null},error:null});mock.admin.mockReturnValue({rpc})
    expect(await (await GET()).json()).toEqual({enabled:false})
    expect(await (await GET()).json()).toEqual({enabled:false})
  })
})
