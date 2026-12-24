import { describe, it, expect, vi, beforeEach } from "vitest"
import { getAllBusinesses, refreshBusinesses } from "./businesses"
import { resetAllStorageCaches } from "./supabase-cache"
const { mockClient } = vi.hoisted(() => ({ mockClient: vi.fn() }))
vi.mock("@/lib/supabase/client", () => ({ getSupabaseBrowserClient: mockClient }))
vi.mock("./team-data", () => ({ usesTeamRoute: vi.fn(async () => false), teamRead: vi.fn() }))
vi.mock("@/lib/feedback/ask-store", () => ({ emitValueMoment: vi.fn() }))
const row = (id: string) => ({ id, owner_id: id, name: id, created_at: "2026-12-24", data: {} })

beforeEach(() => { resetAllStorageCaches(false); localStorage.clear(); vi.clearAllMocks() })
describe("businesses accepted-snapshot localStorage mirror", () => {
  it("clears old persistent mirror even without mounted screens; stale request cannot restore prior owner", async () => {
    let finishOld!: (value: { data: ReturnType<typeof row>[]; error: null }) => void
    const pending = new Promise<{ data: ReturnType<typeof row>[]; error: null }>(resolve => { finishOld = resolve })
    const order = vi.fn().mockReturnValueOnce(pending).mockResolvedValue({ data: [row("account-b")], error: null })
    const from = vi.fn((table: string) => ({ select: () => table === "businesses" ? { order } : Promise.resolve({ data: [], error: null }) }))
    mockClient.mockReturnValue({ from })
    localStorage.setItem("businesses", JSON.stringify([row("old-browser-account")]))
    const old = refreshBusinesses()
    await Promise.resolve()
    expect(order).toHaveBeenCalledTimes(1)
    resetAllStorageCaches(false)
    expect(JSON.parse(localStorage.getItem("businesses")!)).toEqual([])
    await refreshBusinesses()
    expect(getAllBusinesses().map(b => b.id)).toEqual(["account-b"])
    finishOld({ data: [row("account-a-secret")], error: null })
    await old
    expect(getAllBusinesses().map(b => b.id)).toEqual(["account-b"])
    expect(localStorage.getItem("businesses")).toContain("account-b")
    expect(localStorage.getItem("businesses")).not.toContain("account-a-secret")
  })
})
