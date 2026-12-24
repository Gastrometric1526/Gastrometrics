import { beforeEach, afterEach, describe, it, expect, vi } from "vitest"
const mock = vi.hoisted(() => ({
  sends: vi.fn(),
  getUser: vi.fn(),
  reserve: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  list: vi.fn(),
  alreadySent: false,
  counts: { reserved: 2, accepted: 3, needs_review: 1, legacy: 4 } as Record<string, number>,
}))
vi.mock("resend", () => ({ Resend: class { emails = { list: mock.list } } }))
vi.mock("./send-email", () => ({ sendWithRetry: mock.sends, EMAIL_BUDGET_ERROR: "email_budget_exceeded" }))
vi.mock("@/lib/services/founder-grant", () => ({ hasFounderPrice: async () => false }))
vi.mock("@/lib/email-unsubscribe", () => ({ buildUnsubscribeUrl: () => "https://example.invalid/unsub" }))
vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdminClient: () => ({
    auth: { admin: { getUserById: mock.getUser } },
    from: (table: string) => {
      const chain: any = {
        eq: vi.fn((column, value) => { if(column === "delivery_status") chain.status = value; return chain }),
        is: vi.fn((column) => { if(column === "delivery_status") chain.status = "legacy"; return chain }),
        neq: vi.fn(() => chain), gt: vi.fn(() => chain), lte: vi.fn(() => chain), order: vi.fn(() => chain),
        select: vi.fn((column) => { chain.column = column; return chain }),
        in: vi.fn(async () => ({ data: table === "profiles" ? [{ id: "id-1", full_name:"Test", preferred_language:"en" }] : mock.alreadySent ? [{ account_id:"id-1" }] : [], error: null })),
        insert: vi.fn((payload) => { mock.reserve(payload); return { select: () => ({ single: async () => ({ data:{ id:42 }, error:null }) }) } }),
        update: vi.fn((payload) => { mock.update(payload); return { eq: async () => ({ error:null }) } }),
        delete: vi.fn(() => { mock.remove(); return { eq: async () => ({ error:null }) } }),
        limit: vi.fn(async () => ({ data: [{ provider_email_id: "accepted-id" }], error: null })),
        then: (resolve: any) => resolve(table === "account_plans" ? { data: [{ account_id:"id-1", plan_expires_at: "2026-12-28T00:00:00Z" }], error:null } : { count: mock.counts[chain.status], error:null }),
      }
      return chain
    },
  }),
}))
import { founderCheckinKey, runFounderCheckins } from "./founder-checkin"
import { founderDeliveryAudit } from "./founder-delivery-audit"
import { CONTACT_EMAIL } from "@/lib/site-links"
const now = Date.parse("2026-12-24T00:00:00Z")
beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv("FOUNDER_CHECKIN_EXCLUDE", "-")
  vi.stubEnv("RESEND_API_KEY", "synthetic-only")
  mock.alreadySent = false
  mock.getUser.mockResolvedValue({ data: { user: { email:"example@example.invalid", app_metadata: { founder_grant: { at:"2026-12-01" } } } } })
  mock.sends.mockResolvedValue({ data: { id:"accepted-id" }, error:null })
  mock.list.mockResolvedValue({ data: { data:[{ id:"accepted-id", last_event:"delivered", to:["example@example.invalid"], subject:"private" },{ id:"other", last_event:"bounced", to:["private@example.invalid"] }] }, error:null })
})
afterEach(() => vi.unstubAllEnvs())
describe("founder check-in delivery", () => {
  it("dry-run never reserves/sends, reports real reply-to", async () => {
    const result = await runFounderCheckins({ dryRun:true, now })
    expect(result.candidates).toBe(1)
    expect(result.audit?.replyTo).toBe(CONTACT_EMAIL)
    expect(result.sent).toBe(0)
    expect(mock.reserve).not.toHaveBeenCalled()
    expect(mock.sends).not.toHaveBeenCalled()
  })
  it("persistent reservation, explicit reply-to, immutable key, provider ID", async () => {
    const result = await runFounderCheckins({ now })
    expect(mock.reserve).toHaveBeenCalledWith(expect.objectContaining({ delivery_status:"reserved" }))
    expect(mock.sends).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({ replyTo: CONTACT_EMAIL }),expect.any(String),{ idempotencyKey: founderCheckinKey("id-1") })
    expect(founderCheckinKey("id-1")).not.toContain("id-1")
    expect(mock.update).toHaveBeenCalledWith(expect.objectContaining({ delivery_status:"accepted", provider_email_id:"accepted-id" }))
    expect(result.sent).toBe(1)
  })
  it("ambiguous failure retains claim, next run skips; budget hold releases only if no call", async () => {
    mock.sends.mockResolvedValueOnce({ data:null, error:{ name:"application_error" } })
    expect((await runFounderCheckins({ now })).sent).toBe(0)
    expect(mock.update).toHaveBeenCalledWith(expect.objectContaining({ delivery_status:"needs_review" }))
    expect(mock.remove).not.toHaveBeenCalled()
    mock.alreadySent = true
    await runFounderCheckins({ now })
    expect(mock.sends).toHaveBeenCalledTimes(1)
    mock.alreadySent = false
    mock.sends.mockResolvedValueOnce({ data:null, error:{ name:"email_budget_exceeded" } })
    await runFounderCheckins({ now })
    expect(mock.remove).toHaveBeenCalledTimes(1)
  })
  it("audit only aggregates known sampled provider IDs, no recipients or subject", async () => {
    const result = await founderDeliveryAudit()
    expect(result).toMatchObject({ available:true, counts:{ reserved:2, accepted:3, needs_review:1, legacy:4 }, provider:{ sampled:1, counts:{ delivered:1 }, unmatchedRecentAccepted:0 } })
    expect(JSON.stringify(result)).not.toContain("example.invalid")
    expect(JSON.stringify(result)).not.toContain("accepted-id")
    expect(JSON.stringify(result)).not.toContain("private")
  })
})
