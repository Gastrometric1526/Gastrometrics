import { beforeEach, afterEach, describe, expect, it, vi } from "vitest"
import { POST } from "./route"
import { CHANGELOG_BASELINE_KEY, currentChangelogBaseline } from "@/lib/changelog-visibility"
const m = vi.hoisted(()=>({generateLink:vi.fn(),send:vi.fn(),notify:vi.fn()}))
vi.mock("@/lib/rate-limit",()=>({checkRateLimit:()=>({allowed:true})}))
vi.mock("@/lib/team/resolve-owner",()=>({resolveTeamOwnerId:async()=>"owner"}))
vi.mock("@/lib/supabase/server",()=>({getSupabaseServerClient:()=>({auth:{getUser:async()=>({data:{user:{id:"owner",email:"owner@example.invalid"}}})},from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{full_name:"Test Owner",preferred_language:"es"}})})})})})}))
vi.mock("@/lib/supabase/admin",()=>({getSupabaseAdminClient:()=>({auth:{admin:{generateLink:m.generateLink}},from:(t:string)=>({
  select:()=>({eq:()=>t === "account_plans" ? {maybeSingle:async()=>({data:{plan_slug:"chef-ejecutivo",extra_team_seats:0},error:null})}:Promise.resolve(t === "team_members" ? {count:0}:{data:[]})}),
})})}))
vi.mock("@/lib/services/send-email",()=>({sendWithRetry:m.send}))
vi.mock("@/lib/services/notify-owner",()=>({sendOwnerNotification:m.notify,hondurasTime:()=>"test"}))
vi.mock("resend",()=>({Resend:class{}}))
const request=()=>new Request("https://example.invalid/api/team/invite",{method:"POST",body:JSON.stringify({email:"invite@example.invalid",name:"Invite",scope:"dashboard"})})
beforeEach(()=>{vi.clearAllMocks();vi.stubEnv("RESEND_API_KEY","synthetic-only");m.send.mockResolvedValue({error:null});m.notify.mockResolvedValue(undefined);m.generateLink.mockResolvedValue({data:{user:{id:"new"},properties:{action_link:"https://example.invalid/invite"}},error:null})})
afterEach(()=>vi.unstubAllEnvs())
describe("baseline de novedades en invitación de equipo",()=>{
  it("incluye la versión en el alta tipo invite",async()=>{
    expect((await POST(request())).status).toBe(200)
    expect(m.generateLink.mock.calls[0][0]).toMatchObject({type:"invite",options:{data:currentChangelogBaseline()}})
  })
  it("el enlace de cuenta existente no reescribe la marca",async()=>{
    m.generateLink.mockReset().mockResolvedValueOnce({data:null,error:{message:"already registered"}}).mockResolvedValueOnce({data:{user:{id:"old"},properties:{action_link:"https://example.invalid/login"}},error:null})
    expect((await POST(request())).status).toBe(200)
    expect(m.generateLink.mock.calls[1][0].type).toBe("magiclink")
    expect(m.generateLink.mock.calls[1][0].options).not.toHaveProperty("data")
    expect(JSON.stringify(m.generateLink.mock.calls[1])).not.toContain(CHANGELOG_BASELINE_KEY)
  })
})
