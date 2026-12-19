import { describe, expect, it } from "vitest"
import { isPosRow, pickPosConfigRow } from "./pos-rows"

/** Estaciones, horario y plan de la MEP comparten la tabla del POS, pero no son el POS (docs/441). */
describe("filas del POS", () => {
  it("el horario, las estaciones y el plan de la MEP no cuentan como uso del POS", () => {
    expect(["n1::config", "n1::floor", "n1::order::77", "n1::staff", "n1::stations", "n1::mep", "main:u1::mep"].filter(isPosRow)).toEqual(["n1::config", "n1::floor", "n1::order::77"])
  })
  it("un negocio que solo organizó su MEP no tiene configuración del POS", () => {
    expect(pickPosConfigRow([{ id: "n1::mep", kind: "config" }, { id: "n1::stations", kind: "config" }, { id: "n1::staff", kind: "config" }], "n1::config")).toBeUndefined()
  })
  it("usa la fila exacta y, si no está, la configuración guardada con otro id", () => {
    const exact = { id: "n1::config", kind: "config" }
    const old = { id: "vieja", kind: "config" }
    expect(pickPosConfigRow([{ id: "n1::mep", kind: "config" }, old, exact], "n1::config")).toBe(exact)
    expect(pickPosConfigRow([{ id: "n1::mep", kind: "config" }, old], "n1::config")).toBe(old)
  })
})
