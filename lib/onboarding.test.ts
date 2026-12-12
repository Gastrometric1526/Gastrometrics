import { describe, expect, it } from "vitest"
import { onboardingState, welcomeDue } from "./onboarding"
import { EXAMPLE_RECIPE_NAMES } from "./example-seed"

// Bienvenida antes del Dashboard (pedido del dueño, docs/404): sale a cuentas nuevas y a las que
// existen sin ingredientes ni recetas propias; nunca más si tocaron «Saltar» o la terminaron.
describe("¿le toca la bienvenida?", () => {
  const empty = { state: undefined, member: false, ingredients: [], recipes: [], businesses: 0 }

  it("cuenta nueva o existente sin nada propio: sí", () => {
    expect(welcomeDue(empty)).toBe(true)
  })

  it("con un ingrediente o una receta propios: no", () => {
    expect(welcomeDue({ ...empty, ingredients: [{ name: "Harina" }] })).toBe(false)
    expect(welcomeDue({ ...empty, recipes: [{ name: "Brownie" }] })).toBe(false)
  })

  it("los datos de ejemplo no cuentan como propios", () => {
    expect(welcomeDue({ ...empty, ingredients: [{ name: "Pechuga de pollo (ejemplo)" }], recipes: [{ name: EXAMPLE_RECIPE_NAMES[0] }] })).toBe(true)
  })

  it("si tocó «Saltar» o la terminó, nunca más", () => {
    expect(welcomeDue({ ...empty, state: { status: "skipped", at: "2026-12-12T00:00:00.000Z" } })).toBe(false)
    expect(welcomeDue({ ...empty, state: { status: "done", at: "2026-12-12T00:00:00.000Z" } })).toBe(false)
  })

  it("un invitado del equipo no la ve (tiene su recorrido por permisos)", () => {
    expect(welcomeDue({ ...empty, member: true })).toBe(false)
  })

  it("con un negocio creado ya empezó: no", () => {
    expect(welcomeDue({ ...empty, businesses: 1 })).toBe(false)
  })

  it("lee la marca de la cuenta e ignora valores raros", () => {
    expect(onboardingState({ gm_onboarding: { status: "skipped", at: "x" } })).toEqual({ status: "skipped", at: "x" })
    expect(onboardingState({ gm_onboarding: "skipped" })).toBeUndefined()
    expect(onboardingState({ gm_onboarding: { status: "otro" } })).toBeUndefined()
    expect(onboardingState(undefined)).toBeUndefined()
  })
})

import { onboardingBarStep } from "./onboarding"

// docs/413: en la Ficha Técnica la barra de la bienvenida tapaba «Guardar receta» y su «Siguiente»
// salía sin guardar: la receta importada se perdía. Ahí ya no aparece; vuelve en Mis Recetas al guardar.
describe("barra de la bienvenida", () => {
  it("paso 1 en Ingredientes", () => {
    expect(onboardingBarStep(1, "/ingredientes")).toBe(1)
    expect(onboardingBarStep(1, "/mis-recetas")).toBeNull()
  })
  it("paso 2 en Mis Recetas, nunca en la Ficha Técnica", () => {
    expect(onboardingBarStep(2, "/mis-recetas")).toBe(2)
    expect(onboardingBarStep(2, "/ficha-tecnica")).toBeNull()
    expect(onboardingBarStep(2, "/ficha-tecnica/abc")).toBeNull()
  })
  it("sin bienvenida activa, nada", () => {
    expect(onboardingBarStep(null, "/ingredientes")).toBeNull()
  })
})
