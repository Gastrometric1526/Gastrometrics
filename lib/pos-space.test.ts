import { describe, expect, it } from "vitest"
import { isPosRow, pickPosConfigRow, pickSpaceRow, posDayId, spaceKey } from "./pos-rows"

describe("el espacio principal de cada cuenta tiene sus propias filas (docs/445)", () => {
  it("dos cuentas no comparten id; un negocio usa el suyo", () => {
    expect(spaceKey("main", "u1")).not.toBe(spaceKey("main", "u2"))
    expect(spaceKey(null, "u1")).toBe("main:u1")
    expect(spaceKey("b1", "u1")).toBe("b1")
    expect(posDayId("main", "u1", "2026-12-20")).not.toBe(posDayId("main", "u2", "2026-12-20"))
    expect(posDayId("b1", "u1", "2026-12-20")).toBe(posDayId("b1", "u2", "2026-12-20"))
  })
  it("lo guardado antes con «main::» se sigue leyendo hasta que se guarda de nuevo", () => {
    const old = { id: "main::floor" }, now = { id: "main:u1::floor" }
    expect(pickSpaceRow([old], "main:u1", "floor")).toBe(old)
    expect(pickSpaceRow([old, now], "main:u1", "floor")).toBe(now)
    expect(pickSpaceRow([old], "b1", "floor")).toBeUndefined()
  })
  it("un encargo nunca se toma como la configuración del POS", () => {
    const rows = [{ id: "b1::booking::x", kind: "config" }, { id: "b1::customer::y", kind: "config" }]
    expect(rows.some((r) => isPosRow(r.id))).toBe(false)
    expect(pickPosConfigRow(rows, "b1")).toBeUndefined()
  })
})
