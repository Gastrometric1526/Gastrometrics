import { describe, it, expect, vi, beforeEach } from "vitest"
import { act, createElement } from "react"
import { createRoot } from "react-dom/client"
import { getAllBusinesses, refreshBusinesses, useAllBusinesses } from "./businesses"
import { resetAllStorageCaches } from "./supabase-cache"
import { teamRead, usesTeamRoute } from "./team-data"
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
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
  it("does not accept an incomplete membership lookup as loaded and retries", async () => {
    const owner = row("own"), invited = row("invited")
    const selectMembers = vi.fn().mockResolvedValueOnce({ data: null, error: new Error("temporary membership failure") }).mockResolvedValue({ data: [{ business_id: invited.id }], error: null })
    mockClient.mockReturnValue({ from: (table: string) => ({ select: () => table === "businesses" ? { order: () => Promise.resolve({ data: [owner], error: null }) } : selectMembers() }) })
    vi.mocked(usesTeamRoute).mockResolvedValueOnce(true)
    vi.mocked(teamRead).mockResolvedValueOnce([{ ...invited, business_id: null }])
    await refreshBusinesses()
    expect(getAllBusinesses()).toEqual([])
    await refreshBusinesses()
    expect(getAllBusinesses().map(b=>b.id).sort()).toEqual(["invited", "own"])
    expect(teamRead).toHaveBeenCalledWith("businesses", invited.id)
    expect(usesTeamRoute).toHaveBeenCalledWith(invited.id, true)
  })
  it("reactive dashboard ownership becomes visible after bootstrap supersedes a pending business read", async () => {
    let resolveOld!: (value: { data: ReturnType<typeof row>[]; error: null }) => void
    let resolveCurrent!: (value: { data: ReturnType<typeof row>[]; error: null }) => void
    const old = new Promise<{ data: ReturnType<typeof row>[]; error: null }>(resolve => { resolveOld = resolve })
    const current = new Promise<{ data: ReturnType<typeof row>[]; error: null }>(resolve => { resolveCurrent = resolve })
    const order = vi.fn().mockReturnValueOnce(old).mockReturnValueOnce(current)
    mockClient.mockReturnValue({ from: (table: string) => ({ select: () => table === "businesses" ? { order } : Promise.resolve({ data: [], error: null }) }) })
    const earlyRead = refreshBusinesses()
    await Promise.resolve()
    resetAllStorageCaches(true)
    const warmed = refreshBusinesses()
    const el = document.createElement("div"), root = createRoot(el)
    document.body.appendChild(el)
    function OwnerActivityGate() {
      const businesses = useAllBusinesses()
      return businesses.some(b => b.ownerId === "owner") ? createElement("button", null, "Team activity") : null
    }
    try {
      await act(async () => root.render(createElement(OwnerActivityGate)))
      expect(el.textContent).toBe("")
      await act(async () => { resolveOld({ data: [], error: null }); await earlyRead })
      expect(el.textContent).toBe("")
      await act(async () => { resolveCurrent({ data: [row("owner")], error: null }); await warmed })
      expect(el.textContent).toBe("Team activity")
      expect(order).toHaveBeenCalledTimes(2)
    } finally { act(() => root.unmount()); el.remove() }
  })

})
