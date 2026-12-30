import { beforeEach, describe, expect, it, vi } from "vitest"
import { POST } from "./route"
import { CHANGELOG_BASELINE_KEY } from "@/lib/changelog-visibility"
import { LATEST_CHANGELOG_VERSION } from "@/lib/changelog-version"
const m = vi.hoisted(() => ({listUsers:vi.fn(),generateLink:vi.fn(),sendConfirmation:vi.fn(),insert:vi.fn()}))
vi.mock("@/lib/supabase/admin",()=>({getSupabaseAdminClient:()=>({auth:{admin:{listUsers:m.listUsers,generateLink:m.generateLink}},from:()=>({insert:m.insert})})}))
vi.mock("@/lib/services/confirmation-email",()=>({sendConfirmationEmail:m.sendConfirmation}))
vi.mock("@/lib/services/referrals",()=>({recordReferralAtSignup:vi.fn()}))
vi.mock("@/lib/rate-limit",()=>({checkRateLimit:()=>({allowed:true}),getClientIp:()=>"test"}))
const request = () => new Request("https://gastrometrics.example/api/auth/signup", {method:"POST",body:JSON.stringify({ email:"new@example.invalid",password:"test-only-password",acceptedTerms:true,profile:{ preferredLanguage:"es",productUpdatesOptIn:true,[CHANGELOG_BASELINE_KEY]:"forged" }})})
beforeEach(()=>{
  vi.clearAllMocks();m.listUsers.mockResolvedValue({data:{users:[]},error:null});m.generateLink.mockResolvedValue({data:{user:{id:"u1"},properties:{action_link:"https://example.invalid/confirm"}},error:null});m.insert.mockResolvedValue({error:null})
})
describe("registro y avisos de novedades",()=>{
  it("fija la versión real en metadata del alta sin cambiar confirmación ni consentimiento",async()=>{
    expect((await POST(request())).status).toBe(200)
    expect(m.generateLink).toHaveBeenCalledWith(expect.objectContaining({type:"signup", options:expect.objectContaining({data:expect.objectContaining({[CHANGELOG_BASELINE_KEY]:LATEST_CHANGELOG_VERSION, product_updates_opt_in:true,profile_pending:true})})}))
    expect(m.sendConfirmation).toHaveBeenCalledTimes(1)
    expect(m.insert).toHaveBeenCalledWith([{event_name:"signup_completed"}])
  })
  it("no reescribe la marca de una cuenta existente",async()=>{
    m.listUsers.mockResolvedValue({data:{users:[{email:"new@example.invalid"}]},error:null})
    expect((await POST(request())).status).toBe(409)
    expect(m.generateLink).not.toHaveBeenCalled();expect(m.sendConfirmation).not.toHaveBeenCalled()
  })
})
