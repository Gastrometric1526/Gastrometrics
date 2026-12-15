import { describe, expect, it } from "vitest"
import { isEmailConfirmed } from "./email-confirmation"

describe("solo entra una cuenta con el correo confirmado (docs/421)", () => {
  it("correo y contraseña sin confirmar: no entra", () => {
    expect(isEmailConfirmed({ email_confirmed_at: null, app_metadata: { provider: "email" } })).toBe(false)
    expect(isEmailConfirmed({ app_metadata: { provider: "email" } })).toBe(false)
  })
  it("con el correo confirmado: entra", () => {
    expect(isEmailConfirmed({ email_confirmed_at: "2026-12-15T10:00:00Z", app_metadata: { provider: "email" } })).toBe(true)
    expect(isEmailConfirmed({ confirmed_at: "2026-12-15T10:00:00Z" })).toBe(true)
  })
  it("Google ya confirma el correo", () => {
    expect(isEmailConfirmed({ email_confirmed_at: "2026-12-15T10:00:00Z", app_metadata: { provider: "google" } })).toBe(true)
  })
  it("sin cuenta: no", () => {
    expect(isEmailConfirmed(null)).toBe(false)
  })
})
