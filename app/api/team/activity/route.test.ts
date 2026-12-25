import { beforeEach, describe, expect, it, vi } from "vitest"
import { GET } from "./route"
const { mockClient } = vi.hoisted(() => ({ mockClient: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ getSupabaseServerClient: mockClient }))
const owned = { id: "owned", name: "Kitchen" }
function setup({ user = { id: "owner" } as { id: string } | null, plan = "sous-chef" } = {}) {
  const rows = { account_plans: { plan_slug: plan, plan_expires_at: null, extra_team_seats: 0 }, businesses: [owned], team_members: [{ invited_user_id: "worker", name: "Chef" }], activity_log: [{ id: 1, business_id: "owned", user_id: "worker", user_name: "Chef", module: "pdf", action: "exported", entity_label: "invoice", created_at: "2026-12-24T11:00:00Z" }, { id: 2, business_id: "other", user_id: "worker", user_name: "Chef", module: "pdf", action: "exported", entity_label: "invoice", created_at: "2026-12-24T11:00:00Z" }] }
  const eq = vi.fn(), select = vi.fn(), neq = vi.fn(), inFilter = vi.fn(), from = vi.fn((table: keyof typeof rows) => {
    const result = { data: rows[table], error: null }
    const q: any = { then: (resolve: any) => Promise.resolve(result).then(resolve) }
    for (const [method, spy] of [["eq", eq], ["select", select], ["neq", neq], ["in", inFilter]] as const) q[method] = (...args: unknown[]) => { spy(...args); return q }
    for (const method of ["order", "limit", "maybeSingle"]) q[method] = () => q
    return q
  })
  mockClient.mockReturnValue({ auth: { getUser: async () => ({ data: { user }, error: null }) }, from })
  return { from, eq, select, neq, inFilter }
}
const request = (scope = "") => new Request(`https://test.local/api/team/activity${scope ? `?business=${scope}` : ""}`)
beforeEach(() => vi.clearAllMocks())
describe("owner-only team activity API", () => {
  it("rejects unauthenticated and plan-ineligible users before querying activity", async () => {
    const unauth = setup({ user: null })
    expect((await GET(request())).status).toBe(401)
    expect(unauth.from).not.toHaveBeenCalled()
    const low = setup({ plan: "foodie" })
    expect((await GET(request())).status).toBe(403)
    expect(low.from).not.toHaveBeenCalledWith("activity_log")
  })
  it("denies arbitrary business filter even when RLS membership could permit it", async () => {
    const spy = setup()
    expect((await GET(request("other"))).status).toBe(403)
    expect(spy.eq).toHaveBeenCalledWith("owner_id", "owner")
    expect(spy.from).not.toHaveBeenCalledWith("activity_log")
  })
  it("selects and returns only owned non-owner activity, no entity details or metadata", async () => {
    const spy = setup()
    const response = await GET(request("owned"))
    expect(response.status).toBe(200)
    expect(response.headers.get("Cache-Control")).toBe("private, no-store")
    expect(spy.inFilter).toHaveBeenCalledWith("business_id", ["owned"])
    expect(spy.neq).toHaveBeenCalledWith("user_id", "owner")
    expect(spy.select).toHaveBeenCalledWith("id,business_id,user_id,user_name,module,action,entity_label,created_at,receipt_line_count:metadata->lineCount,receipt_unknown_prices:metadata->unknownPriceLines,receipt_stock_applied:metadata->stockApplied")
    const body = await response.json()
    expect(body.events).toHaveLength(1)
    expect(body.events[0]).toMatchObject({ actor: "Chef", pdfKind: "invoice", action: "exported", business: owned })
    expect(body.events[0]).not.toHaveProperty("entity_label")
  })
})
