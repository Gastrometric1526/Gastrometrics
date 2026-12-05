import { describe, it, expect, beforeEach, afterEach, vi } from "vitest"
import type { Resend } from "resend"
import { sendWithRetry, __emailTiming } from "./send-email"
import { emailFrom } from "./email-from"
import { CONTACT_EMAIL } from "@/lib/site-links"

// docs/377 (revisión del backend, puntos J y K).
function fakeResend() {
  const send = vi.fn(async (_payload: unknown) => ({ data: { id: "ok" }, error: null }))
  return { resend: { emails: { send } } as unknown as Resend, send }
}

const base = { from: "GastroMetrics <hola@gastrometrics.org>", to: ["x@y.z"], subject: "s", html: "<p>h</p>" }

beforeEach(() => {
  __emailTiming.enabled = false
})

describe("respuestas a los correos de la app (J)", () => {
  it("si el correo no dice a dónde responder, la respuesta va al correo de contacto", async () => {
    const { resend, send } = fakeResend()
    await sendWithRetry(resend, base)
    expect(send.mock.calls[0][0]).toMatchObject({ replyTo: CONTACT_EMAIL })
  })

  it("respeta una dirección de respuesta propia", async () => {
    const { resend, send } = fakeResend()
    await sendWithRetry(resend, { ...base, replyTo: "otra@ejemplo.com" })
    expect(send.mock.calls[0][0]).toMatchObject({ replyTo: "otra@ejemplo.com" })
  })
})

describe("remitente (K)", () => {
  const saved = process.env.FEEDBACK_NOTIFY_FROM
  afterEach(() => {
    if (saved === undefined) delete process.env.FEEDBACK_NOTIFY_FROM
    else process.env.FEEDBACK_NOTIFY_FROM = saved
  })

  it("usa FEEDBACK_NOTIFY_FROM cuando está definida", () => {
    process.env.FEEDBACK_NOTIFY_FROM = "GastroMetrics <avisos@gastrometrics.org>"
    expect(emailFrom()).toBe("GastroMetrics <avisos@gastrometrics.org>")
  })

  it("sin la variable, usa el dominio propio y nunca el remitente de prueba de Resend", () => {
    delete process.env.FEEDBACK_NOTIFY_FROM
    expect(emailFrom()).toBe("GastroMetrics <hola@gastrometrics.org>")
    expect(emailFrom()).not.toContain("resend.dev")
  })
})
