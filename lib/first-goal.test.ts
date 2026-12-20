import { describe, expect, it } from "vitest"
import { goalDestination } from "./first-goal"

describe("adónde seguir según lo que se quiere resolver (docs/452)", () => {
  it("lleva a la parte elegida si el plan la incluye", () => {
    expect(goalDestination("inventory", () => true)?.href).toBe("/inventario")
    expect(goalDestination("sales", () => true)?.href).toBe("/salon")
  })
  it("sin la función en el plan, lleva a la Ficha: nunca a una pantalla bloqueada", () => {
    expect(goalDestination("sales", () => false)?.href).toBe("/ficha-tecnica")
  })
  it("sin respuesta no sugiere nada", () => {
    expect(goalDestination(undefined, () => true)).toBeNull()
    expect(goalDestination("otra", () => true)).toBeNull()
  })
})
