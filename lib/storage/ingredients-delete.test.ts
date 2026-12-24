import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  rows: vi.fn(),
  deleteRows: vi.fn(),
  scoped: vi.fn(),
  deletedIds: vi.fn(),
  team: vi.fn(),
  teamRead: vi.fn(),
  teamDelete: vi.fn(),
}))
vi.mock("@/lib/supabase/client", () => ({
  getSupabaseBrowserClient: () => ({
    auth: { getUser: mocks.auth },
    from: (table: string) => ({
      select: () => {
        let after: string | null = null
        let scope: string | null = null
        const q = {
          eq: (_column: string, value: string) => { scope = value; return q },
          is: (_column: string, value: null) => { scope = value; return q },
          order: () => q,
          gt: (_column: string, value: string) => { after = value; return q },
          limit: async (count: number) => {
            const result = await mocks.rows()
            if (result.error) return result
            const data = (result.data ?? []).filter((row: {id: string; business_id: string | null}) => row.business_id === scope && (after === null || row.id > after))
              .sort((a: {id: string}, b: {id: string}) => a.id.localeCompare(b.id)).slice(0, count)
            return { data, error: null }
          },
        }
        return q
      },
      delete: () => ({
        in: (_column: string, ids: string[]) => {
          mocks.deletedIds(table, ids)
          const scope = (column: string, value: string | null) => {
            mocks.scoped(column, value)
            return { select: () => mocks.deleteRows() }
          }
          return { eq: scope, is: scope }
        },
      }),
    }),
  }),
}))
vi.mock("./team-data", () => ({
  usesTeamRoute: mocks.team,
  teamRead: mocks.teamRead,
  teamDelete: mocks.teamDelete,
}))

import { ensureIngredientsLoaded, getIngredients, deleteIngredientsBatch } from "./ingredients"

function rows(scope: string) {
  return ["a", "b", "c"].map(id => ({
    id: scope + id, name: id, category: "OTROS", business_id: scope, data: {},
  }))
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.auth.mockResolvedValue({ data: { user: { id: "owner" } }, error: null })
  mocks.team.mockResolvedValue(false)
})

describe("deleteIngredientsBatch", () => {
  it("deletes only chosen scoped rows and keeps unconfirmed rows in cache", async () => {
    const scope = "delete-scope-1"
    mocks.rows.mockResolvedValue({ data: rows(scope), error: null })
    await ensureIngredientsLoaded(scope)
    mocks.deleteRows.mockResolvedValue({ data: [{ id: scope + "a" }], error: null })
    expect(await deleteIngredientsBatch([scope + "a", scope + "b", "other-id"], scope)).toEqual([scope + "a"])
    expect(mocks.deletedIds).toHaveBeenCalledWith("ingredients", [scope + "a", scope + "b"])
    expect(mocks.scoped).toHaveBeenCalledWith("business_id", scope)
    expect(getIngredients(scope).map(ingredient => ingredient.id)).toEqual([scope + "b", scope + "c"])
  })

  it("does not mutate or delete without verified session", async () => {
    const scope = "delete-scope-2"
    mocks.rows.mockResolvedValue({ data: rows(scope), error: null })
    await ensureIngredientsLoaded(scope)
    mocks.auth.mockResolvedValue({ data: { user: null }, error: null })
    expect(await deleteIngredientsBatch([scope + "a"], scope)).toEqual([])
    expect(mocks.deletedIds).not.toHaveBeenCalled()
    expect(getIngredients(scope)).toHaveLength(3)
  })

  it("uses the team route for cost-restricted users, never sends other-scope IDs", async () => {
    const scope = "delete-scope-3"
    mocks.team.mockResolvedValue(true)
    mocks.teamRead.mockResolvedValue(rows(scope))
    mocks.teamDelete.mockResolvedValue(undefined)
    await ensureIngredientsLoaded(scope)
    expect(await deleteIngredientsBatch([scope + "a", "other-id"], scope)).toEqual([scope + "a"])
    expect(mocks.teamDelete).toHaveBeenCalledWith("ingredients", scope, [scope + "a"])
    expect(mocks.deletedIds).not.toHaveBeenCalled()
    expect(getIngredients(scope).map(i => i.id)).toEqual([scope + "b", scope + "c"])
  })
})
