import { describe, it, expect } from "vitest"
import { selectAllById, selectByIds } from "./select-all-by-id"

const makeRows = (count: number) => Array.from({ length: count }, (_, n) => ({ id: String(n).padStart(6, "0") }))
type Row = { id: string }
function builder(rows: Row[], cap: number, cursors: (string | null)[], failAfter?: string, repeat = false) {
  let after: string | null = null
  return {
    order() { return this },
    gt(_column: string, value: string) { after = value; return this },
    async limit(count: number) {
      cursors.push(after)
      if (after && after === failAfter) return { data: null, error: new Error("network") }
      return { data: rows.filter((row) => repeat || after === null || row.id > after).slice(0, Math.min(cap, count)), error: null }
    },
  }
}

describe("selectAllById", () => {
  it.each([0, 1000, 1634])("returns all %s rows even with a cap of 1000", async (count) => {
    const rows = makeRows(count)
    const cursors: (string | null)[] = []
    expect(await selectAllById(() => builder(rows, 1000, cursors))).toEqual(rows)
    expect(cursors).toEqual(count === 0 ? [null] : count === 1000 ? [null, "000999"] : [null, "000999", "001633"])
  })
  it("keeps reading when the server cap is smaller than the requested page", async () => {
    const rows = makeRows(1634)
    expect(await selectAllById(() => builder(rows, 137, []))).toEqual(rows)
  })
  it("rejects a failed second page instead of returning partial data", async () => {
    const rows = makeRows(1634)
    await expect(selectAllById(() => builder(rows, 1000, [], "000999"))).rejects.toThrow("network")
  })
  it("rejects a repeated page rather than hanging", async () => {
    await expect(selectAllById(() => builder(makeRows(1634), 1000, [], undefined, true))).rejects.toThrow("Cursor")
  })
  it("loads all requested IDs with bounded batches and no duplicate rows", async () => {
    const rows = makeRows(1634)
    const chunks: string[][] = []
    const result = await selectByIds([...rows.map(r => r.id), rows[0].id], ids => {
      chunks.push(ids)
      return builder(rows.filter(r => ids.includes(r.id)), 17, [])
    })
    expect(result).toEqual(rows)
    expect(chunks.every(ids => ids.length <= 50)).toBe(true)
  })
})
