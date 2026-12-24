import { beforeEach, describe, expect, it, vi } from "vitest"
import { countSheetSessionMatches, loadCountSheetScope } from "./count-sheet-scope"
const { mockClient } = vi.hoisted(() => ({ mockClient: vi.fn() }))
vi.mock("@/lib/supabase/client", () => ({ getSupabaseBrowserClient: mockClient }))
vi.mock("@/lib/storage/team-data", () => ({ teamRead: vi.fn() }))
beforeEach(() => vi.clearAllMocks())
function setup(serverId = "a", localId = "a", count = 1, failAfterFirst = false) {
  const getUser = vi.fn(async () => ({ data: { user: { id: serverId } }, error: null }))
  const getSession = vi.fn(async () => ({ data: { session: { user: { id: localId } } }, error: null }))
  const eq = vi.fn(), is = vi.fn(), gt = vi.fn()
  const ingredients = Array.from({length: count}, (_, i) => ({ id: String(i).padStart(6,"0"), name: "Ingredient " + i, category: "BEBIDAS", data: { unit: "unidad" }, business_id: null, owner_id: "a" }))
  const all = [...ingredients, { ...ingredients[0], id: "foreign-owner", owner_id: "b" }, { ...ingredients[0], id: "foreign-business", business_id: "b1" }]
  const from = vi.fn((table: string) => {
    let rows = [...all], cursor: string | null = null
    const result = { data: { data: { stations: [] } }, error: null }
    const q: any = { then: (resolve: any) => Promise.resolve(result).then(resolve) }
    q.select = () => q; q.maybeSingle = () => q
    q.eq = (col: string, value: string) => { eq(col,value); if(table === "ingredients") rows = rows.filter(r => (r as any)[col] === value); return q }
    q.is = (col: string, value: null) => { is(col,value); if(table === "ingredients") rows = rows.filter(r => (r as any)[col] === value); return q }
    q.order = () => { rows.sort((a,b)=>a.id.localeCompare(b.id)); return q }
    q.gt = (_col: string, after: string) => { gt(after); cursor=after; rows = rows.filter(r=>r.id>after); return q }
    q.limit = async (n: number) => failAfterFirst && cursor ? {data:null,error:new Error("page unavailable")} : {data: rows.slice(0, Math.min(n,1000)),error:null}
    return q
  })
  mockClient.mockReturnValue({ auth: { getUser, getSession }, from })
  return { getUser, getSession, from, eq, is, gt }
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
  it.each([1000, 1634])("reads all %s main rows and never a foreign owner or business", async count => {
    const client = setup("a", "a", count)
    const sheet = await loadCountSheetScope("a", null)
    expect(sheet.ingredients).toHaveLength(count)
    expect(sheet.ingredients.at(-1)?.id).toBe(String(count-1).padStart(6,"0"))
    expect(sheet.ingredients.some(i=>i.id.startsWith("foreign"))).toBe(false)
    expect(client.gt).toHaveBeenCalled()
  })
  it("does not return a partial sheet if a later page fails", async () => {
    setup("a", "a", 1634, true)
    await expect(loadCountSheetScope("a", null)).rejects.toThrow(/page unavailable/)
  })
  it("discards data if the session changed after fetching", async () => {
    const client = setup()
    client.getUser.mockResolvedValueOnce({ data: { user: { id: "a" } }, error: null }).mockResolvedValueOnce({ data: { user: { id: "b" } }, error: null })
    await expect(loadCountSheetScope("a", null)).rejects.toThrow(/session changed/)
  })
})
