import { describe, it, expect } from "vitest"
import { DEFAULT_EMAIL_RUN_CAP, emailRunCap, stepCapWithinRun } from "./email-step-caps"
import { createRunClock } from "./cron-time-budget"

// docs/377, punto I: el plan gratis de Resend es de 100 correos al día. Si la tarea diaria
// los gasta todos, ese día no salen las confirmaciones de cuenta ni las de contraseña.
describe("tope de correos de toda la corrida (I)", () => {
  it("por defecto deja lugar a los correos de registro y contraseña del día", () => {
    expect(emailRunCap(undefined)).toBe(DEFAULT_EMAIL_RUN_CAP)
    expect(DEFAULT_EMAIL_RUN_CAP).toBeLessThanOrEqual(70)
  })

  it("EMAIL_RUN_CAP lo cambia (por ejemplo, con Resend Pro)", () => {
    expect(emailRunCap("500")).toBe(500)
    expect(emailRunCap("no")).toBe(DEFAULT_EMAIL_RUN_CAP)
  })

  it("un paso nunca pasa lo que queda de la corrida", () => {
    expect(stepCapWithinRun("recordatorios", 0, 70, undefined)).toBe(60)
    expect(stepCapWithinRun("recordatorios", 50, 70, undefined)).toBe(20)
    expect(stepCapWithinRun("recordatorios", 70, 70, undefined)).toBe(0)
    expect(stepCapWithinRun("recordatorios", 90, 70, undefined)).toBe(0)
  })

  it("respeta el tope propio del paso", () => {
    expect(stepCapWithinRun("chat de soporte sin respuesta", 0, 70, undefined)).toBe(20)
  })
})

// docs/377, punto L: Vercel corta la tarea a los 60 s y los últimos pasos no corrían.
describe("tiempo de la tarea diaria (L)", () => {
  it("hay tiempo hasta el presupuesto y después no", () => {
    let now = 1000
    const clock = createRunClock(45_000, () => now)
    expect(clock.hasTime()).toBe(true)
    now += 44_999
    expect(clock.hasTime()).toBe(true)
    now += 1
    expect(clock.hasTime()).toBe(false)
  })
})
