import { describe, expect, it } from "vitest"
import { claimCronLock, releaseCronLock, type LockClient } from "./cron-lock"

// docs/391: dos corridas al mismo tiempo (la programada y una a mano, o un reintento de
// Vercel) no procesan a las mismas personas: la segunda no arranca mientras la primera corre.
function fakeDb(): LockClient & { rows: Map<string, string | null> } {
  const rows = new Map<string, string | null>()
  return {
    rows,
    async insertLock(key, until) {
      if (rows.has(key)) return "exists"
      rows.set(key, until)
      return "ok"
    },
    async takeExpiredLock(key, until, nowIso) {
      const current = rows.get(key)
      if (current && current > nowIso) return false
      rows.set(key, until)
      return true
    },
    async releaseLock(key, nowIso) {
      rows.set(key, nowIso)
    },
  }
}

describe("candado de la tarea diaria", () => {
  const t0 = Date.parse("2026-12-12T14:52:00Z")
  it("la primera corrida lo toma; la segunda, al mismo tiempo, no", async () => {
    const db = fakeDb()
    expect(await claimCronLock(db, "activation-emails", 300_000, t0)).toBe(true)
    expect(await claimCronLock(db, "activation-emails", 300_000, t0 + 1000)).toBe(false)
  })
  it("al terminar se suelta y otra corrida puede entrar", async () => {
    const db = fakeDb()
    await claimCronLock(db, "activation-emails", 300_000, t0)
    await releaseCronLock(db, "activation-emails", t0 + 60_000)
    expect(await claimCronLock(db, "activation-emails", 300_000, t0 + 61_000)).toBe(true)
  })
  it("si una corrida murió sin soltarlo, vence solo", async () => {
    const db = fakeDb()
    await claimCronLock(db, "activation-emails", 300_000, t0)
    expect(await claimCronLock(db, "activation-emails", 300_000, t0 + 301_000)).toBe(true)
  })
  it("si la base falla, la corrida sigue (los correos ya se reservan uno por uno)", async () => {
    const broken: LockClient = {
      insertLock: async () => { throw new Error("sin base") },
      takeExpiredLock: async () => { throw new Error("sin base") },
      releaseLock: async () => { throw new Error("sin base") },
    }
    expect(await claimCronLock(broken, "activation-emails", 300_000, t0)).toBe(true)
    await expect(releaseCronLock(broken, "activation-emails", t0)).resolves.toBeUndefined()
  })
})
