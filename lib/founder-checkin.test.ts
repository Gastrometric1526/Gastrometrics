import { describe, it, expect } from "vitest"
import { checkinDue, checkinKind, parseExcludeList, renderFounderCheckin, CHECKIN_SENDER_NAME, checkinFrom } from "./founder-checkin"
import { FOUNDER_CHECKIN_COPY } from "./i18n/founder-checkin-copy"

const DAY = 24 * 60 * 60 * 1000
const now = Date.UTC(2026, 11, 6, 14, 0, 0)
const endsIn = (days: number) => new Date(now + days * DAY).toISOString()

describe("correo personal de fin de mes gratis (docs/378)", () => {
  it("sale desde 5 días antes; si se pasó (ya estaba en el rango al publicarlo), hasta 2 días antes", () => {
    expect(checkinDue(endsIn(5), now)).toBe(true)
    expect(checkinDue(endsIn(4), now)).toBe(true)
    expect(checkinDue(endsIn(3), now)).toBe(true)
    expect(checkinDue(endsIn(2.16), now)).toBe(true)
    expect(checkinDue(endsIn(2), now)).toBe(false)
    expect(checkinDue(endsIn(5.01), now)).toBe(false)
    expect(checkinDue(endsIn(-1), now)).toBe(false)
  })

  it("distingue cocina fundadora e invitado; el resto no lo recibe", () => {
    expect(checkinKind({ founder_grant: { at: "2026-11-10" } })).toBe("founder")
    // Revocada desde /admin (docs/396): ya no recibe el correo de fundadora.
    expect(checkinKind({ founder_grant: { at: "2026-11-10", seat: "revoked" } })).toBeNull()
    expect(checkinKind({ referral: { by: "x", code: "c", at: "2026-11-10", status: "pending", giftAt: "2026-11-10" } })).toBe("invitee")
    // Invitado sin regalo aplicado: no tiene mes gratis.
    expect(checkinKind({ referral: { by: "x", code: "c", at: "2026-11-10", status: "pending" } })).toBe(null)
    expect(checkinKind({})).toBe(null)
  })

  it("la lista de exclusión ignora mayúsculas y espacios", () => {
    const list = parseExcludeList(" Uno@Example.com, dos@example.com ;tres@example.com\n")
    expect(list.has("uno@example.com")).toBe(true)
    expect(list.has("dos@example.com")).toBe(true)
    expect(list.has("tres@example.com")).toBe(true)
    expect(parseExcludeList(undefined).size).toBe(0)
  })

  it("saluda con el primer nombre, o sin nombre si no hay", () => {
    const withName = renderFounderCheckin({ lang: "es", firstName: "Ana", kind: "founder", unsubscribeUrl: "https://x/u" })
    expect(withName.text.startsWith("Hola, Ana:")).toBe(true)
    const noName = renderFounderCheckin({ lang: "es", firstName: "", kind: "founder", unsubscribeUrl: "https://x/u" })
    expect(noName.text.startsWith("Hola:")).toBe(true)
  })

  it("la fundadora lee «Cocina Fundadora»; el invitado, quién lo invitó", () => {
    const founder = renderFounderCheckin({ lang: "es", firstName: "Ana", kind: "founder", unsubscribeUrl: "https://x/u" })
    expect(founder.text).toContain("Cocina Fundadora")
    const invitee = renderFounderCheckin({ lang: "es", firstName: "Ana", kind: "invitee", inviterName: "Luis", unsubscribeUrl: "https://x/u" })
    expect(invitee.text).toContain("Luis")
    expect(invitee.text).not.toContain("Cocina Fundadora")
    const inviteeNoName = renderFounderCheckin({ lang: "es", firstName: "Ana", kind: "invitee", unsubscribeUrl: "https://x/u" })
    expect(inviteeNoName.text).not.toContain("{inviter}")
  })

  it("el HTML escapa el nombre y lleva el enlace para darse de baja", () => {
    const r = renderFounderCheckin({ lang: "es", firstName: "<b>Ana</b>", kind: "founder", unsubscribeUrl: "https://x/u?a=1&b=2" })
    expect(r.html).not.toContain("<b>Ana</b>")
    expect(r.html).toContain("&lt;b&gt;Ana&lt;/b&gt;")
    expect(r.html).toContain("https://x/u?a=1&amp;b=2")
    expect(r.text).toContain("https://x/u?a=1&b=2")
  })

  it("está en los 6 idiomas, con firma y sin marcas sin llenar", () => {
    for (const lang of ["es", "en", "da", "fr", "pt", "zh"] as const) {
      expect(FOUNDER_CHECKIN_COPY[lang]).toBeDefined()
      for (const kind of ["founder", "invitee"] as const) {
        const r = renderFounderCheckin({ lang, firstName: "Ana", kind, inviterName: "Luis", unsubscribeUrl: "https://x/u" })
        expect(r.subject.length).toBeGreaterThan(5)
        expect(r.text).toContain("José Daniel Romero")
        expect(r.text).toContain("https://www.gastrometrics.org/")
        expect(r.text).toContain("Ana")
        expect(r.text).not.toMatch(/\{[a-z]+\}/)
      }
    }
    // Idioma desconocido: español.
    expect(renderFounderCheckin({ lang: "xx", firstName: "", kind: "founder", unsubscribeUrl: "u" }).text.startsWith("Hola:")).toBe(true)
  })

  it("el remitente se ve como persona", () => {
    expect(CHECKIN_SENDER_NAME).toBe("José Daniel Romero · GastroMetrics")
  })
  it("la dirección es la de siempre; solo cambia el nombre que se ve", () => {
    expect(checkinFrom("GastroMetrics <hola@gastrometrics.org>")).toBe("José Daniel Romero · GastroMetrics <hola@gastrometrics.org>")
    expect(checkinFrom("hola@gastrometrics.org")).toBe("José Daniel Romero · GastroMetrics <hola@gastrometrics.org>")
  })
})

describe("precio de fundadora en el correo (docs/454)", () => {
  it("solo la fundadora que ya lo aseguró lee el precio de 9.99, en su idioma", () => {
    const yes = renderFounderCheckin({ lang: "es", firstName: "Ana", kind: "founder", founderPrice: true, unsubscribeUrl: "https://x/u" })
    expect(yes.text).toContain("9.99")
    expect(yes.html).toContain("33.4 %")
    expect(renderFounderCheckin({ lang: "en", firstName: "Ana", kind: "founder", founderPrice: true, unsubscribeUrl: "https://x/u" }).text).toContain("9.99")
    expect(renderFounderCheckin({ lang: "es", firstName: "Ana", kind: "founder", unsubscribeUrl: "https://x/u" }).text).not.toContain("9.99")
    expect(renderFounderCheckin({ lang: "es", firstName: "Ana", kind: "invitee", founderPrice: true, unsubscribeUrl: "https://x/u" }).text).not.toContain("9.99")
  })
})
