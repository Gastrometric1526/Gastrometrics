import { describe, expect, it } from "vitest"
import { isWelcomeEvent, summarizeWelcome, welcomeEventName } from "./welcome-metrics"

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
