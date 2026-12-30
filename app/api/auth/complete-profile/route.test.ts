import { beforeEach, describe, expect, it, vi } from "vitest"
import { POST } from "./route"
import { CHANGELOG_BASELINE_KEY, currentChangelogBaseline } from "@/lib/changelog-visibility"
const m = vi.hoisted(() => ({getUser:vi.fn(),before:vi.fn(),update:vi.fn(),updateUser:vi.fn(),events:vi.fn()}))
vi.mock("@/lib/supabase/server",()=>({getSupabaseServerClient:()=>({auth:{getUser:m.getUser}})}))
vi.mock("@/lib/supabase/admin",()=>({getSupabaseAdminClient:()=>({
  auth:{admin:{updateUserById:m.updateUser}},from:(t:string)=>t === "profiles" ? {select:()=>({eq:()=>({maybeSingle:m.before})}),update:()=>({eq:m.update})}:{insert:m.events},
})}))
vi.mock("@/lib/services/referrals",()=>({recordReferralAtSignup:vi.fn()}))
const request=()=>new Request("https://example.invalid/api/auth/complete-profile", {method:"POST",body:JSON.stringify({fullName:"Synthetic User",nationality:"HN",currency:"HNL",acceptedTerms:true})})
const authUser=(providers:string[], user_metadata:Record<string,unknown>={})=>({id:"test",email:"synthetic@example.invalid",app_metadata:{providers},user_metadata})
beforeEach(()=>{
  vi.clearAllMocks();m.getUser.mockResolvedValue({data:{user:authUser(["google"],{keep:"preserved"})}});m.before.mockResolvedValue({data:{terms_version:null},error:null});m.update.mockResolvedValue({error:null});m.events.mockResolvedValue({error:null});m.updateUser.mockResolvedValue({error:null})
})
describe("baseline de novedades al completar el registro con Google",()=>{
  it("se fija para el primer registro obligatorio y mantiene la metadata existente",async()=>{
    expect((await POST(request())).status).toBe(200)
    expect(m.updateUser).toHaveBeenCalledWith("test",{user_metadata:expect.objectContaining({...currentChangelogBaseline(),keep:"preserved",profile_pending:false})})
    expect(m.events).toHaveBeenCalledWith([{event_name:"signup_completed"}])
  })
  it("no marca como vistas las novedades de usuarios con términos existentes ni cuentas con Google enlazado",async()=>{
    m.before.mockResolvedValue({data:{terms_version:"1.9"},error:null})
    expect((await POST(request())).status).toBe(200)
    expect(m.updateUser.mock.calls[0][1].user_metadata).not.toHaveProperty(CHANGELOG_BASELINE_KEY)
    m.before.mockResolvedValue({data:{terms_version:null},error:null})
    m.getUser.mockResolvedValue({data:{user:authUser(["email","google"])}})
    expect((await POST(request())).status).toBe(200)
    expect(m.updateUser.mock.calls[1][1].user_metadata).not.toHaveProperty(CHANGELOG_BASELINE_KEY)
  })
  it("mantiene marca del alta por correo y no reemplaza una version anterior",async()=>{
    m.before.mockResolvedValue({data:{terms_version:"1.9"},error:null})
    m.getUser.mockResolvedValue({data:{user:authUser(["email"],{[CHANGELOG_BASELINE_KEY]:"previous"})}})
    expect((await POST(request())).status).toBe(200)
    expect(m.updateUser.mock.calls[0][1].user_metadata[CHANGELOG_BASELINE_KEY]).toBe("previous")
  })
})
