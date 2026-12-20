import { describe, expect, it } from "vitest"
import { TRIAL_DAYS, trialDecision, trialPlanFor } from "./first-result-trial"

const base = { now: Date.parse("2027-01-10T12:00:00Z"), planSlug: "foodie", hasSubscription: false, costedRecipes: 1, meta: {} }

// docs/457 (decisión del dueño): después del primer resultado, 14 días sin tarjeta del plan más adecuado.
describe("prueba de 14 días tras la primera receta con costo", () => {
  it("con su primera receta con costo, en Foodie y sin pruebas antes: 14 días", () => {
    const d = trialDecision({ ...base, tables: false })
    expect(TRIAL_DAYS).toBe(14)
    expect(d).toEqual({ eligible: true, planSlug: "chef-de-partie", expiresAt: "2027-01-24T12:00:00.000Z" })
  })
  it("con mesas, el plan adecuado es Sous Chef (POS profesional)", () => {
    expect(trialPlanFor(true)).toBe("sous-chef")
    expect(trialPlanFor(false)).toBe("chef-de-partie")
  })
  it("sin receta con costo todavía, no", () => {
    expect(trialDecision({ ...base, costedRecipes: 0, tables: false }).eligible).toBe(false)
  })
  it("una sola vez, y nunca a fundadoras, invitados por referido, planes pagados ni planes asignados", () => {
    expect(trialDecision({ ...base, tables: false, meta: { trial_grant: { at: "2026-12-01" } } }).eligible).toBe(false)
    expect(trialDecision({ ...base, tables: false, meta: { founder_grant: { at: "2026-12-01" } } }).eligible).toBe(false)
    expect(trialDecision({ ...base, tables: false, meta: { referral: { status: "active" } } }).eligible).toBe(false)
    expect(trialDecision({ ...base, tables: false, hasSubscription: true }).eligible).toBe(false)
    expect(trialDecision({ ...base, tables: false, planSlug: "home-cook" }).eligible).toBe(false)
  })
})
