import { describe, expect, it } from "vitest"
import { GUARANTEE_DAYS, ACCIDENTAL_RENEWAL_HOURS, refundEligibility } from "./refund-policy"

const day = 86_400_000
const paidAt = "2027-01-01T12:00:00Z"
const at = (ms: number) => Date.parse(paidAt) + ms

// docs/457 (política del dueño): garantía de 14 días sobre el primer pago; renovación accidental
// hasta 72 horas, sujeta a revisión; cobros duplicados o fallos graves se revisan siempre.
describe("política de devolución", () => {
  it("primer pago (mensual o anual) dentro de 14 días: devolución completa", () => {
    expect(GUARANTEE_DAYS).toBe(14)
    expect(refundEligibility({ kind: "guarantee", firstPayment: true, paidAt, amountCents: 35000, now: at(7 * day) })).toEqual({ eligible: true, refundableCents: 35000, review: false })
    expect(refundEligibility({ kind: "guarantee", firstPayment: true, paidAt, amountCents: 35000, now: at(14 * day) }).eligible).toBe(true)
  })
  it("después de 14 días, o si no es el primer pago: no hay garantía (conserva el acceso hasta el fin del período)", () => {
    expect(refundEligibility({ kind: "guarantee", firstPayment: true, paidAt, amountCents: 35000, now: at(14 * day + 1000) })).toEqual({ eligible: false, refundableCents: 0, review: false })
    expect(refundEligibility({ kind: "guarantee", firstPayment: false, paidAt, amountCents: 3500, now: at(day) }).eligible).toBe(false)
  })
  it("renovación accidental: hasta 72 horas, con revisión", () => {
    expect(ACCIDENTAL_RENEWAL_HOURS).toBe(72)
    expect(refundEligibility({ kind: "accidental_renewal", firstPayment: false, paidAt, amountCents: 3500, now: at(71 * 3_600_000) })).toEqual({ eligible: true, refundableCents: 3500, review: true })
    expect(refundEligibility({ kind: "accidental_renewal", firstPayment: false, paidAt, amountCents: 3500, now: at(73 * 3_600_000) }).eligible).toBe(false)
  })
  it("cobro duplicado o incorrecto y fallo grave: siempre a revisión, sin plazo", () => {
    expect(refundEligibility({ kind: "duplicate", firstPayment: false, paidAt, amountCents: 3500, now: at(60 * day) })).toEqual({ eligible: true, refundableCents: 3500, review: true })
    expect(refundEligibility({ kind: "service", firstPayment: false, paidAt, amountCents: 3500, now: at(60 * day) }).review).toBe(true)
  })
  it("un cobro de 0 nunca es reembolsable", () => {
    expect(refundEligibility({ kind: "guarantee", firstPayment: true, paidAt, amountCents: 0, now: at(day) }).eligible).toBe(false)
  })
})
