import { describe, it, expect } from "vitest"
import { claimStripeEvent, releaseStripeEvent } from "./event-dedupe"

// docs/377, punto D: Stripe puede entregar el mismo aviso dos veces casi a la vez. El id del
// aviso se anota antes de procesarlo; el segundo encuentra la fila y no hace nada.
function fakeDb(opts: { missingTable?: boolean } = {}) {
  const ids = new Set<string>()
  const db = {
    from: (_table: string) => ({
      insert: async (row: { id: string }) => {
        if (opts.missingTable) return { error: { code: "PGRST205", message: "Could not find the table" } }
        if (ids.has(row.id)) return { error: { code: "23505", message: "duplicate key" } }
        ids.add(row.id)
        return { error: null }
      },
      delete: () => ({
        eq: async (_col: string, id: string) => {
          ids.delete(id)
          return { error: null }
        },
      }),
    }),
  }
  return { db, ids }
}

const event = { id: "evt_1", type: "invoice.paid" }

describe("avisos de Stripe repetidos (D)", () => {
  it("el primero se procesa y el repetido no", async () => {
    const { db } = fakeDb()
    expect(await claimStripeEvent(db, event)).toBe("new")
    expect(await claimStripeEvent(db, event)).toBe("duplicate")
  })

  it("si el proceso falla, se libera para que el reintento de Stripe sí corra", async () => {
    const { db } = fakeDb()
    await claimStripeEvent(db, event)
    await releaseStripeEvent(db, event.id)
    expect(await claimStripeEvent(db, event)).toBe("new")
  })

  it("sin la migración 0043, se procesa como antes", async () => {
    const { db } = fakeDb({ missingTable: true })
    expect(await claimStripeEvent(db, event)).toBe("unavailable")
  })
})
