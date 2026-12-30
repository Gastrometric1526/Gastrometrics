import { beforeEach, afterEach, describe, expect, it, vi } from "vitest"
import { sendAdminInvite } from "./admin-invite"
import { currentChangelogBaseline } from "@/lib/changelog-visibility"
const m=vi.hoisted(()=>({generateLink:vi.fn(),send:vi.fn()}))
vi.mock("@/lib/supabase/admin",()=>({getSupabaseAdminClient:()=>({auth:{admin:{generateLink:m.generateLink}}})}))
vi.mock("@/lib/services/send-email",()=>({sendWithRetry:m.send}))
vi.mock("resend",()=>({Resend:class{}}))
beforeEach(()=>{vi.clearAllMocks();vi.stubEnv("RESEND_API_KEY","synthetic-only");m.send.mockResolvedValue({error:null})})
afterEach(()=>vi.unstubAllEnvs())
describe("baseline al invitar una nueva cuenta al panel",()=>{
  it("incluye la versión en el alta y no altera los permisos",async()=>{
    m.generateLink.mockResolvedValue({data:{properties:{action_link:"https://example.invalid/invite"}},error:null})
    expect(await sendAdminInvite({email:"new@example.invalid",invitedBy:null})).toEqual({ok:true,newAccount:true})
    expect(m.generateLink.mock.calls[0][0]).toMatchObject({type:"invite",options:{data:{admin_invite:true,...currentChangelogBaseline()}}})
  })
  it("cuenta previa conserva su acceso directo al panel",async()=>{
    m.generateLink.mockResolvedValue({data:null,error:{message:"already registered"}})
    expect(await sendAdminInvite({email:"existing@example.invalid",invitedBy:null})).toEqual({ok:true,newAccount:false})
    expect(m.generateLink).toHaveBeenCalledTimes(1)
    expect(m.send).toHaveBeenCalledTimes(1)
  })
})
