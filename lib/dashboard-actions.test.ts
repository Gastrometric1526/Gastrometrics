import { describe, expect, it } from "vitest"
import { pendingActions } from "./dashboard-actions"

describe("«Qué hacer hoy» solo lo que hay que hacer (docs/423)", () => {
  const a = (id: string, tone: "critical" | "warn" | "info" | "ok") => ({ id, tone })
  it("quita lo que ya está bien y lo informativo", () => {
    expect(pendingActions([a("precio", "ok"), a("margen", "info"), a("stock", "warn")]).map((x) => x.id)).toEqual(["stock"])
  })
  it("lo crítico primero, después en el orden de la lista", () => {
    expect(pendingActions([a("x", "warn"), a("y", "critical"), a("z", "warn")]).map((x) => x.id)).toEqual(["y", "x", "z"])
  })
  it("sin pendientes, nada", () => {
    expect(pendingActions([a("x", "ok"), a("m", "info")])).toEqual([])
  })
})
