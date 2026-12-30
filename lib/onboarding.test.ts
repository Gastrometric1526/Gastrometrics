import { describe, expect, it } from "vitest"
import { onboardingState, WELCOME_DECISION_VERSION } from "./onboarding"

describe("marca persistida de bienvenida", () => {
  it("lee marcas históricas y decisiones versionadas, ignora valores sin estado terminal", () => {
    expect(onboardingState({ gm_onboarding: { status: "skipped", at: "x" } })).toEqual({ status: "skipped", at: "x" })
    expect(onboardingState({ gm_onboarding: { status: "done", at: "x", version: WELCOME_DECISION_VERSION } })).toEqual({ status: "done", at: "x", version: WELCOME_DECISION_VERSION })
    expect(onboardingState({ gm_onboarding: { status: "skipped", at: "x", version: 3 } })?.version).toBe("invalid")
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
