import { beforeEach, describe, expect, it, vi } from "vitest"

const state = vi.hoisted(() => ({
  business: { data: { owner_id: "owner" } as null | { owner_id: string }, error: null as unknown },
  plan: { data: { plan_slug: "sous-chef", plan_expires_at: null } as null | { plan_slug: string; plan_expires_at: string | null }, error: null as unknown },
  userRpc: vi.fn(),
  adminRpc: vi.fn(),
}))
vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdminClient: () => ({
    from: (table: string) => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => table === "businesses" ? state.business : state.plan }) }),
    }),
    rpc: state.adminRpc,
  }),
}))
vi.mock("@/lib/supabase/server", () => ({ getSupabaseServerClient: () => ({ rpc: state.userRpc }) }))
import { billingAccountFor, reserveUrlImport, commitUrlImport } from "./url-import-quota"

beforeEach(() => {
  state.business = { data: { owner_id: "owner" }, error: null }
  state.plan = { data: { plan_slug: "sous-chef", plan_expires_at: null }, error: null }
  state.userRpc.mockReset().mockResolvedValue({ data: true, error: null })
  state.adminRpc.mockReset()
})

describe("URL import billing", () => {
  it("uses the owner account only for an active permitted member", async () => {
    expect(await billingAccountFor("member", "b")).toEqual({ accountId: "owner", planSlug: "sous-chef" })
    expect(state.userRpc).toHaveBeenCalledWith("is_business_member", { target_business_id: "b" })
    expect(state.userRpc).toHaveBeenCalledWith("has_feature_access", { target_business_id: "b", feature_key: "recipes" })
  })

  it("denies inactive member or missing recipe permission rather than falling back", async () => {
    state.userRpc.mockResolvedValueOnce({ data: false, error: null })
    expect(await billingAccountFor("member", "b")).toBeNull()
    state.userRpc.mockResolvedValueOnce({ data: true, error: null }).mockResolvedValueOnce({ data: false, error: null })
    expect(await billingAccountFor("member", "b")).toBeNull()
  })

  it("denies a locked owner business and missing business", async () => {
    expect(await billingAccountFor("owner", "b")).toBeNull()
    state.business.data = null
    expect(await billingAccountFor("owner", "b")).toBeNull()
  })

  it("throws on database and permission-check failures", async () => {
    const err = new Error("temporary")
    state.userRpc.mockResolvedValueOnce({ data: null, error: err })
    await expect(billingAccountFor("member", "b")).rejects.toBe(err)
    state.plan.error = err
    await expect(billingAccountFor("owner", null)).rejects.toBe(err)
  })

  it("expired personal plan has the free quota", async () => {
    state.plan.data = { plan_slug: "sous-chef", plan_expires_at: "2000-01-01T00:00:00Z" }
    expect(await billingAccountFor("owner", "main")).toEqual({ accountId: "owner", planSlug: "foodie" })
  })

  it("passes request identity and claim token to v2 and fails closed on RPC errors", async () => {
    const claim = { key: "key", accountId: "owner", requesterId: "member", month: "2026-12", fingerprint: "hash", claimId: "token" }
    state.adminRpc.mockResolvedValueOnce({ data: { ok: false, reason: "conflict" }, error: null })
    expect(await reserveUrlImport({ ...claim, limit: 3 })).toEqual({ state: "conflict", used: null })
    expect(state.adminRpc).toHaveBeenCalledWith("url_import_reserve_v2", {
      p_key: "key", p_account: "owner", p_requester: "member", p_month: "2026-12", p_fingerprint: "hash", p_claim: "token", p_limit: 3,
    })
    state.adminRpc.mockRejectedValue(new Error("offline"))
    expect(await reserveUrlImport({ ...claim, limit: 3 })).toEqual({ state: "unavailable", used: null })
    expect(await commitUrlImport(claim, {})).toBeNull()
  })
})
