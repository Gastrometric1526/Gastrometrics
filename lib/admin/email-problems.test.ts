import { describe, expect, it } from "vitest"
import { emailProblemsNeedAttention } from "./email-problems"

// docs/390: un solo rebote de hace 12 días (Resend ya no le escribe a esa dirección) dejaba
// «Hay correos que rebotaron o fallaron» en /admin durante semanas. Avisa solo lo reciente.
const now = Date.parse("2026-12-11T20:00:00Z")
const ago = (days: number) => new Date(now - days * 86_400_000).toISOString()

describe("¿los correos con problema piden atención?", () => {
  it("un rebote de hace 12 días ya no", () => {
    expect(emailProblemsNeedAttention([{ at: ago(12) }], now)).toBe(false)
  })
  it("uno de los últimos 7 días sí", () => {
    expect(emailProblemsNeedAttention([{ at: ago(12) }, { at: ago(2) }], now)).toBe(true)
  })
  it("sin problemas, no", () => {
    expect(emailProblemsNeedAttention([], now)).toBe(false)
  })
})
