import { beforeEach, describe, expect, it, vi } from "vitest"
const mock = vi.hoisted(() => ({ getUser: vi.fn(), rpc: vi.fn(), snapshot: vi.fn(), push: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ getSupabaseServerClient: () => ({ auth: { getUser: mock.getUser } }) }))
vi.mock("@/lib/supabase/admin", () => ({ getSupabaseAdminClient: () => ({ rpc: mock.rpc }) }))
vi.mock("@/lib/services/account-snapshots", () => ({ takeAccountSnapshot: mock.snapshot }))
vi.mock("@/lib/services/activity-push-server", () => ({ sendActivityPush: mock.push }))
import { POST } from "./route"

const request = (confirmEmail = "owner@example.test") => new Request("http://localhost/api/account/wipe-content", { method: "POST", body: JSON.stringify({ confirmEmail, accountId: "other-account" }) })

describe("wipe account content", () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mock.getUser.mockResolvedValue({ data: { user: { id: "owner", email: "owner@example.test" } } })
    mock.snapshot.mockResolvedValue({ path: "test-backup" })
    mock.rpc.mockResolvedValue({ error: null })
    mock.push.mockResolvedValue(undefined)
  })
  it("does not wipe without email confirmation", async () => {
    expect((await POST(request("other@example.test"))).status).toBe(400)
    expect(mock.snapshot).not.toHaveBeenCalled()
    expect(mock.rpc).not.toHaveBeenCalled()
  })
  it("fails closed if the backup fails", async () => {
    mock.snapshot.mockRejectedValue(new Error("storage_down"))
    expect((await POST(request())).status).toBe(500)
    expect(mock.rpc).not.toHaveBeenCalled()
  })
  it("uses only the authenticated account and invokes the atomic RPC once", async () => {
    expect((await POST(request())).status).toBe(200)
    expect(mock.snapshot).toHaveBeenCalledWith("owner", "before_wipe")
    expect(mock.rpc).toHaveBeenCalledExactlyOnceWith("wipe_account_content", { p_account: "owner" })
    expect(mock.snapshot.mock.invocationCallOrder[0]).toBeLessThan(mock.rpc.mock.invocationCallOrder[0])
  })
  it("does not report failed SQL as success", async () => {
    mock.rpc.mockResolvedValue({ error: { code: "42P01" } })
    expect((await POST(request())).status).toBe(500)
    expect(mock.push).not.toHaveBeenCalled()
  })
  it("does not misreport a successful wipe if notification fails", async () => {
    mock.push.mockRejectedValue(new Error("push_down"))
    expect((await POST(request())).status).toBe(200)
  })
})
