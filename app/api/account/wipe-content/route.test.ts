import { beforeEach, describe, expect, it, vi } from "vitest"
const mock = vi.hoisted(() => ({ getUser: vi.fn(), admin: vi.fn(), snapshot: vi.fn(), push: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ getSupabaseServerClient: () => ({ auth: { getUser: mock.getUser } }) }))
vi.mock("@/lib/supabase/admin", () => ({ getSupabaseAdminClient: mock.admin }))
vi.mock("@/lib/services/account-snapshots", () => ({ takeAccountSnapshot: mock.snapshot }))
vi.mock("@/lib/services/activity-push-server", () => ({ sendActivityPush: mock.push }))
import { POST } from "./route"

const request = (confirmEmail = "owner@example.test", extra = {}) => new Request("http://localhost/api/account/wipe-content", { method: "POST", body: JSON.stringify({ confirmEmail, accountId: "other-account", ...extra }) })

describe("self-service content wipe is fail closed until complete restore is verified", () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mock.getUser.mockResolvedValue({ data: { user: { id: "owner", email: "owner@example.test" } } })
  })
  function noSideEffects() {
    expect(mock.admin).not.toHaveBeenCalled()
    expect(mock.snapshot).not.toHaveBeenCalled()
    expect(mock.push).not.toHaveBeenCalled()
  }
  it("rejects unauthenticated requests without any side effect", async () => {
    mock.getUser.mockResolvedValue({ data: { user: null } })
    expect((await POST(request())).status).toBe(401)
    noSideEffects()
  })
  it("rejects incorrect confirmation", async () => {
    expect((await POST(request("other@example.test"))).status).toBe(400)
    noSideEffects()
  })
  it("verified account/email still cannot bypass pause or claim success", async () => {
    const response = await POST(request(" OWNER@example.test ", { backupVerified: true, force: true, confirmAll: true }))
    expect(response.status).toBe(503)
    expect(await response.json()).toMatchObject({ code: "wipe_restore_unverified", supportPath: "/contacto" })
    noSideEffects()
  })
})
