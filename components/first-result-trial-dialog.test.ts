import { describe, expect, it } from "vitest"
import { trialOfferDue } from "./first-result-trial-dialog"

// docs/457: la oferta sale como mucho 2 veces, con 7 días entre una y otra, y nunca si la persona apagó las invitaciones.
describe("cuándo sale la oferta de 14 días", () => {
  const now = Date.parse("2027-01-20T12:00:00Z")
  const day = 86_400_000
  it("la primera vez, sí", () => expect(trialOfferDue(null, null, now)).toBe(true))
  it("antes de 7 días, no; después, una segunda vez", () => {
    expect(trialOfferDue(JSON.stringify({ times: 1, lastAt: now - 3 * day }), null, now)).toBe(false)
    expect(trialOfferDue(JSON.stringify({ times: 1, lastAt: now - 8 * day }), null, now)).toBe(true)
  })
  it("nunca una tercera vez ni después de aceptarla", () => {
    expect(trialOfferDue(JSON.stringify({ times: 2, lastAt: now - 30 * day }), null, now)).toBe(false)
    expect(trialOfferDue(JSON.stringify({ done: true }), null, now)).toBe(false)
  })
  it("con las invitaciones apagadas, no", () => {
    expect(trialOfferDue(null, JSON.stringify({ allOff: true }), now)).toBe(false)
  })
})
