import { beforeEach, describe, expect, it, vi } from "vitest"
import { countSheetSessionMatches, loadCountSheetScope } from "./count-sheet-scope"
const { mockClient } = vi.hoisted(() => ({ mockClient: vi.fn() }))
vi.mock("@/lib/supabase/client", () => ({ getSupabaseBrowserClient: mockClient }))
vi.mock("@/lib/storage/team-data", () => ({ teamRead: vi.fn() }))
beforeEach(() => vi.clearAllMocks())
function setup(serverId = "a", localId = "a") {
  const getUser = vi.fn(async () => ({ data: { user: { id: serverId } }, error: null }))
  const getSession = vi.fn(async () => ({ data: { session: { user: { id: localId } } }, error: null }))
  const eq = vi.fn(), is = vi.fn()
  const from = vi.fn((table: string) => {
    const data = table === "ingredients" ? [{ id: "1", name: "One", category: "BEBIDAS", data: { unit: "unidad" } }] : { data: { stations: [] } }
    const result = { data, error: null }
    const q: any = { then: (resolve: any) => Promise.resolve(result).then(resolve) }
    q.select = () => q; q.maybeSingle = () => q
    q.eq = (...args: unknown[]) => { eq(...args); return q }
    q.is = (...args: unknown[]) => { is(...args); return q }
    return q
  })
  mockClient.mockReturnValue({ auth: { getUser, getSession }, from })
  return { getUser, getSession, from, eq, is }
}
describe("Fresh count sheet account scope", () => {
  it("rejects current or locally changed account before fetching", async () => {
    const client = setup("b", "b")
    await expect(loadCountSheetScope("a", null)).rejects.toThrow(/session changed/)
    expect(client.from).not.toHaveBeenCalled()
    setup("a", "b")
    expect(await countSheetSessionMatches("a")).toBe(false)
  })
  it("uses owner ID and business null for main rows, plus account-specific station ID", async () => {
    const client = setup()
    expect((await loadCountSheetScope("a", null)).ingredients).toHaveLength(1)
    expect(client.eq).toHaveBeenCalledWith("owner_id", "a")
    expect(client.eq).toHaveBeenCalledWith("id", "main:a::stations")
    expect(client.is).toHaveBeenCalledWith("business_id", null)
  })
  it("discards data if the session changed after fetching", async () => {
    const client = setup()
    client.getUser.mockResolvedValueOnce({ data: { user: { id: "a" } }, error: null }).mockResolvedValueOnce({ data: { user: { id: "b" } }, error: null })
    await expect(loadCountSheetScope("a", null)).rejects.toThrow(/session changed/)
  })
})
