import { describe, expect, it } from "vitest"
import { planEndsAt, planEndsByCancellation, planExpiryOf, type PlanStatus } from "./plan-status"

const DAY = 24 * 60 * 60 * 1000
const inDays = (d: number) => new Date(Date.now() + d * DAY).toISOString()
const base: PlanStatus = {
  planSlug: "sous-chef",
  planExpiresAt: null,
  hasSubscription: false,
  renewal: null,
  referralBankDays: 0,
  cancelAtPeriodEnd: false,
  currentPeriodEnd: null,
  referralCanEarn: true,
}

describe("cuándo se acaba el plan (docs/165, docs/370)", () => {
  it("plan asignado: su vencimiento", () => {
    const s = { ...base, planExpiresAt: inDays(2) }
    expect(planEndsAt(s)).toBe(s.planExpiresAt)
    expect(planEndsByCancellation(s)).toBe(false)
    expect(planExpiryOf(s)?.reminderStage).toBe("3d")
  })

  it("suscripción cancelada: el fin del período pagado, con aviso 3 días antes", () => {
    const s = { ...base, hasSubscription: true, cancelAtPeriodEnd: true, currentPeriodEnd: inDays(2) }
    expect(planEndsAt(s)).toBe(s.currentPeriodEnd)
    expect(planEndsByCancellation(s)).toBe(true)
    expect(planExpiryOf(s)?.reminderStage).toBe("3d")
  })

  it("una suscripción activa que se renueva sola no se acaba", () => {
    const s = { ...base, hasSubscription: true, cancelAtPeriodEnd: false, currentPeriodEnd: inDays(2), planExpiresAt: inDays(2) }
    expect(planEndsAt(s)).toBeNull()
    expect(planExpiryOf(s)).toBeNull()
  })

  it("Foodie y lo ya vencido no avisan", () => {
    expect(planExpiryOf({ ...base, planSlug: "foodie", planExpiresAt: inDays(2) })).toBeNull()
    expect(planExpiryOf({ ...base, planExpiresAt: inDays(-1) })).toBeNull()
    expect(planEndsByCancellation({ ...base, planSlug: "foodie", hasSubscription: true, cancelAtPeriodEnd: true, currentPeriodEnd: inDays(2) })).toBe(false)
  })
})
