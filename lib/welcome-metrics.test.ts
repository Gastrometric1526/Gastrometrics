import { describe, expect, it } from "vitest"
import { isWelcomeEvent, summarizeWelcome, welcomeAccounts, welcomeEventName } from "./welcome-metrics"

const row = (account: string, kind: string) => ({ event_name: welcomeEventName(kind as never), business_id: account })

describe("eventos de la bienvenida (docs/408)", () => {
  it("solo acepta los eventos conocidos", () => {
    expect(isWelcomeEvent("shown")).toBe(true)
    expect(isWelcomeEvent("skipped:2")).toBe(true)
    expect(isWelcomeEvent("skipped:9")).toBe(false)
    expect(isWelcomeEvent("<script>")).toBe(false)
    expect(welcomeEventName("done")).toBe("welcome:done")
  })
})

describe("summarizeWelcome (docs/408)", () => {
  it("sin datos todo es cero", () => {
    expect(summarizeWelcome([], new Set())).toMatchObject({ shown: 0, done: 0, skipped: 0, pending: 0, withData: 0 })
  })

  it("cuenta cuentas, no clics, y dónde se saltó", () => {
    const rows = [
      row("a", "shown"), row("a", "shown"), row("a", "import:1"), row("a", "import:2"), row("a", "done"),
      row("b", "shown"), row("b", "skipped:hello"),
      row("c", "shown"), row("c", "manual:1"), row("c", "skipped:2"),
      row("d", "shown"),
    ]
    const s = summarizeWelcome(rows, new Set(["a", "c"]))
    expect(s.shown).toBe(4)
    expect(s.done).toBe(1)
    expect(s.skipped).toBe(2)
    expect(s.pending).toBe(1)
    expect(s.skippedAt).toEqual({ hello: 1, "1": 0, "2": 1 })
    expect(s.import1).toBe(1)
    expect(s.import2).toBe(1)
    expect(s.manual1).toBe(1)
    expect(s.manual2).toBe(0)
    // Con ingredientes o recetas propias hoy: a y c, de 4 que la vieron.
    expect(s.withData).toBe(2)
    expect(s.withDataPercent).toBe(50)
    expect(s.donePercent).toBe(25)
    expect(s.skippedPercent).toBe(50)
  })

  it("una cuenta que la terminó después de saltarla cuenta como terminada", () => {
    const s = summarizeWelcome([row("a", "shown"), row("a", "skipped:1"), row("a", "done")], new Set())
    expect(s.done).toBe(1)
    expect(s.skipped).toBe(0)
  })
})


const event = (id: string, type: string, created_at = "2026-12-29T10:00:00Z") => ({ business_id: id, event_name: `welcome:${type}`, created_at })
const user = (id: string, state?: "done" | "skipped", confirmed = true) => ({ id, email: `${id}@example.invalid`, state, confirmed })

describe("estado por cuenta de bienvenida", () => {
  it("distingue decisiones persistidas, eventos, pendiente y no registrado", () => {
    const users = [user("a", "done"), user("b", "skipped"), user("c"), user("d"), user("e"), user("f", undefined, false), user("g")]
    const rows = [event("c", "done"), event("d", "skipped:2"), event("e", "shown"), event("g", "invented"), event("deleted", "done")]
    expect(welcomeAccounts(users, rows).map(r => [r.userId,r.status,r.confirmed])).toEqual([
      ["a","done",true],["b","skipped",true],["c","done",true],["d","skipped",true],["e","pending",true],["f","unrecorded",false],["g","unrecorded",true],
    ])
  })
  it("completion beats later skip", () => {
    const rows = [event("a","done"), event("b","skipped:1","2026-12-29T08:00:00Z"), event("b","done"), event("c","done"), event("c","skipped:2","2026-12-29T12:00:00Z")]
    expect(welcomeAccounts([user("a","skipped"),user("b"),user("c")],rows).map(r => r.status)).toEqual(["done","done","done"])
  })
  it("no convierte elegir importar ni tener datos propios en completar bienvenida", () => {
    const rows = [event("a","shown"),event("a","import:1"),event("a","import:2")]
    expect(welcomeAccounts([user("a")], rows)[0].status).toBe("pending")
    expect(summarizeWelcome(rows,new Set(["a"]))).toMatchObject({done:0,pending:1,import1:1,import2:1,withData:1})
  })
})

// La nueva oportunidad no convierte un skip histórico en una omisión definitiva antes de contestar.
describe("second-chance event telemetry", () => {
  const old = "2026-12-01T10:00:00Z"
  const now = "2026-12-31T10:00:00Z"
  const user = { id: "legacy", email: "legacy@example.invalid", confirmed: true, state: "skipped" as const }
  const event = (event_name: string, created_at = now) => ({ event_name, business_id: user.id, created_at })
  it("old skip + reoffer shown is pending; a renewed skip closes at actual step", () => {
    const rows = [event("welcome:shown", old), event("welcome:skipped:1", old), event("welcome:v2:shown")]
    expect(welcomeAccounts([user], rows)[0].status).toBe("pending")
    expect(summarizeWelcome(rows, new Set())).toMatchObject({ shown: 1, pending: 1, skipped: 0 })
    const again = [...rows, event("welcome:v2:skipped:2")]
    expect(welcomeAccounts([user], again)[0].status).toBe("skipped")
    expect(summarizeWelcome(again, new Set())).toMatchObject({ shown: 1, pending: 0, skipped: 1, skippedAt: {hello: 0, "1": 0, "2": 1} })
  })
  it("reoffer completion overrides stale old skip on metadata write failure; never revives done", () => {
    const rows = [event("welcome:skipped:hello", old), event("welcome:v2:shown"), event("welcome:v2:done")]
    expect(welcomeAccounts([user], rows)[0].status).toBe("done")
    expect(summarizeWelcome(rows,new Set())).toMatchObject({done:1,skipped:0})
    expect(welcomeAccounts([{...user,state:"done"}], [event("welcome:v2:shown")])[0].status).toBe("done")
  })
})

it("never downgrades a confirmed completion when simultaneous v2 skip wins in Auth or event order", () => {
  const account = { ...user("race", "skipped"), stateVersion: "2026-12-30-v2" }
  const done = event("race","v2:done","2026-12-30T12:00:00Z")
  const skip = event("race","v2:skipped:2","2026-12-30T12:00:01Z")
  const shown = event("race","v2:shown","2026-12-30T11:00:00Z")
  for (const events of [[shown, done, skip], [skip, done, shown]]) {
    expect(welcomeAccounts([account],events)[0].status).toBe("done")
    expect(summarizeWelcome(events,new Set())).toMatchObject({done:1,skipped:0})
  }
})
