import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
const mock = vi.hoisted(() => ({ identity:vi.fn(), member:vi.fn(), rpc:vi.fn(), enabled:vi.fn() }))
vi.mock("@/lib/admin-auth", () => ({ getAdminIdentity:mock.identity }))
vi.mock("@/lib/admin/members-server", () => ({ getAdminMember:mock.member }))
vi.mock("@/lib/services/workspace-recovery", () => ({ supportRecoveryEnabled:()=>mock.enabled() && process.env.VERIFIED_ADMIN_WORKSPACE_RESTORE === "true",recoveryRpc:mock.rpc }))
import { GET, POST } from "./route"
const userId="11111111-1111-1111-1111-111111111111", recoveryId="22222222-2222-2222-2222-222222222222"
const subject="owner@example.test", customer="customer@example.test"
const snapshot={ accountId:userId,serverNow:"2026-12-26T10:00:00Z",state:"available",
  point:{ id:recoveryId,createdAt:"2026-12-26T09:00:00Z",settingsWipeConfirmedAt:"2026-12-26T09:00:01Z",expiresAt:"2027-01-09T09:00:00Z",restoredAt:null,restoredByAdmin:null },
  accountDeletion:null }
const get=()=>GET(new Request("http://localhost/api/admin/workspace-recovery?userId="+userId))
const post=(extra={})=>POST(new Request("http://localhost/api/admin/workspace-recovery",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"restore",userId,recoveryId,confirmEmail:customer,...extra})}))
beforeEach(()=>{
  vi.resetAllMocks(); vi.stubEnv("VERIFIED_ADMIN_WORKSPACE_RESTORE","")
  mock.identity.mockResolvedValue({kind:"account",email:subject})
  mock.member.mockResolvedValue({ready:true,member:{role:"owner",status:"active"}})
  mock.enabled.mockReturnValue(false)
})
afterEach(()=>vi.unstubAllEnvs())
describe("admin workspace recovery",()=>{
  it.each([[null,401],[{kind:"code"},403]])("rejects absent or unattributable owner session",async(identity,status)=>{
    mock.identity.mockResolvedValue(identity)
    expect((await get())?.status).toBe(status)
    expect((await post())?.status).toBe(status)
    expect(mock.rpc).not.toHaveBeenCalled()
  })
  it.each([{ready:false,member:null},{ready:true,member:{role:"admin",status:"active"}},{ready:true,member:{role:"owner",status:"pending"}}])("rejects owners not verified active",async membership=>{
    mock.member.mockResolvedValue(membership)
    expect((await get())?.status).toBe(403)
    expect((await post())?.status).toBe(403)
    expect(mock.rpc).not.toHaveBeenCalled()
  })
  it("uses only requested account, signed owner and safe allowlisted metadata; no-store",async()=>{
    mock.rpc.mockResolvedValue({...snapshot,payload:{secret:"private"},point:{...snapshot.point,payload:"private"}})
    const result=(await get())!
    expect(result.headers.get("cache-control")).toBe("private, no-store")
    expect(await result.json()).toEqual({...snapshot,restoreEnabled:false})
    expect(mock.rpc).toHaveBeenCalledExactlyOnceWith("admin_workspace_recovery_status",{p_account:userId,p_actor_email:subject})
  })
  it("returns unavailable rather than infer no point on missing RPC/schema or mismatched account",async()=>{
    mock.rpc.mockRejectedValueOnce(new Error("could not find function")).mockResolvedValueOnce({...snapshot,accountId:recoveryId})
    for(let i=0;i<2;i++) expect(await (await get())!.json()).toMatchObject({accountId:userId,state:"unavailable",point:null,restoreEnabled:false})
  })
  it.each([[false,"true"],[true,"false"],[false,"false"]])("requires both independent flags (%s,%s)",async (enabled,gate)=>{
    mock.enabled.mockReturnValue(enabled);vi.stubEnv("VERIFIED_ADMIN_WORKSPACE_RESTORE",gate as string)
    expect((await post({force:true,verified:true}))?.status).toBe(503)
    expect(mock.rpc).not.toHaveBeenCalled()
  })
  it("calls only the transactional audited wrapper when both gates open and inputs valid",async()=>{
    mock.enabled.mockReturnValue(true);vi.stubEnv("VERIFIED_ADMIN_WORKSPACE_RESTORE","true")
    mock.rpc.mockResolvedValueOnce(snapshot).mockResolvedValueOnce(true)
    expect(await (await post({actorEmail:"fake",sourceId:"fake",confirmEmail:" "+customer+" "}))!.json()).toEqual({ok:true})
    expect(mock.rpc).toHaveBeenNthCalledWith(1,"admin_workspace_recovery_status",{p_account:userId,p_actor_email:subject})
    expect(mock.rpc).toHaveBeenNthCalledWith(2,"admin_workspace_restore_verified",{p_account:userId,p_recovery:recoveryId,p_actor_email:subject,p_confirm_email:customer})
  })
  it("never mutates against old schema, unmarked or nonmatching points",async()=>{
    mock.enabled.mockReturnValue(true);vi.stubEnv("VERIFIED_ADMIN_WORKSPACE_RESTORE","true")
    mock.rpc.mockResolvedValueOnce({...snapshot,point:{...snapshot.point,settingsWipeConfirmedAt:undefined}})
      .mockResolvedValueOnce({...snapshot,state:"none",point:null})
      .mockResolvedValueOnce({...snapshot,point:{...snapshot.point,id:"33333333-3333-3333-3333-333333333333"}})
    for(let i=0;i<3;i++) expect((await post())?.status).toBe(409)
    expect(mock.rpc.mock.calls.every(([name])=>name==="admin_workspace_recovery_status")).toBe(true)
  })
  it("does not mutate invalid requests or report success for conflict/replay",async()=>{
    mock.enabled.mockReturnValue(true);vi.stubEnv("VERIFIED_ADMIN_WORKSPACE_RESTORE","true")
    for(const bad of [{action:"wipe"},{userId:"x"},{recoveryId:"x"},{confirmEmail:""}]) expect((await post(bad))?.status).toBe(400)
    expect(mock.rpc).not.toHaveBeenCalled()
    mock.rpc.mockResolvedValueOnce(snapshot).mockRejectedValueOnce(Error("workspace_changed")).mockResolvedValueOnce(snapshot).mockResolvedValueOnce(false)
    expect((await post())?.status).toBe(409)
    expect((await post())?.status).toBe(409)
  })
})
