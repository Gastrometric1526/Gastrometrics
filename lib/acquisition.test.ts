import { describe, expect, it } from "vitest"
import { ACQUISITION_TTL_DAYS, campaignLabel, freshAcquisition, parseAcquisition, pickStoredAcquisition, sanitizeAcquisition, shouldAttachToAccount } from "./acquisition"

const NOW = new Date("2026-12-10T12:00:00Z")

// docs/383: saber de qué campaña vino cada cuenta (UTM), sin etiquetas de publicidad.
describe("campaña de la primera visita", () => {
  it("lee los utm del enlace y la página de llegada", () => {
    const a = parseAcquisition("?utm_source=Google&utm_medium=cpc&utm_campaign=costeo-dic26&utm_content=calculadora&utm_term=food%20cost", "/calculadora-food-cost", NOW)
    expect(a).toEqual({ source: "google", medium: "cpc", campaign: "costeo-dic26", content: "calculadora", term: "food cost", landing: "/calculadora-food-cost", at: NOW.toISOString() })
  })

  it("sin utm pero con gclid o fbclid: Google o Meta de pago, sin guardar el identificador", () => {
    expect(parseAcquisition("?gclid=abc123", "/", NOW)).toMatchObject({ source: "google", medium: "cpc", campaign: null })
    const meta = parseAcquisition("?fbclid=xyz", "/", NOW)
    expect(meta).toMatchObject({ source: "meta", medium: "paid_social" })
    expect(JSON.stringify(meta)).not.toContain("xyz")
  })

  it("una visita sin campaña no guarda nada", () => {
    expect(parseAcquisition("", "/", NOW)).toBeNull()
    expect(parseAcquisition("?tour=equipo", "/ficha-tecnica", NOW)).toBeNull()
  })

  it("limpia valores raros y largos (nada de correos ni texto libre)", () => {
    const a = sanitizeAcquisition({ source: "<script>x</script>", campaign: "a".repeat(200), term: "ana@correo.com", landing: "/x?y=1", at: NOW.toISOString(), extra: 1 })
    expect(a?.source).toBe("scriptxscript")
    expect(a?.campaign).toHaveLength(60)
    expect(a?.term).toBeNull()
    expect(a?.landing).toBe("/x")
    expect(a && "extra" in a).toBe(false)
    expect(sanitizeAcquisition("hola")).toBeNull()
    expect(sanitizeAcquisition({ at: "x" })).toBeNull()
  })

  it("se queda la primera campaña; vence a los 90 días", () => {
    const old = { source: "google", medium: "cpc", campaign: "a", content: null, term: null, landing: "/", at: "2026-12-01T00:00:00.000Z" }
    const next = { ...old, source: "meta", at: NOW.toISOString() }
    expect(pickStoredAcquisition(old, next, NOW)).toBe(old)
    const expired = { ...old, at: new Date(NOW.getTime() - (ACQUISITION_TTL_DAYS + 1) * 86_400_000).toISOString() }
    expect(pickStoredAcquisition(expired, next, NOW)).toBe(next)
    expect(pickStoredAcquisition(null, next, NOW)).toBe(next)
  })

  it("solo se pega a una cuenta nueva (menos de un día) y que no tenga ya una", () => {
    expect(shouldAttachToAccount({ createdAt: "2026-12-10T08:00:00Z", existing: undefined }, NOW)).toBe(true)
    expect(shouldAttachToAccount({ createdAt: "2026-12-01T08:00:00Z", existing: undefined }, NOW)).toBe(false)
    expect(shouldAttachToAccount({ createdAt: "2026-12-10T08:00:00Z", existing: { source: "google" } }, NOW)).toBe(false)
  })

  it("nombre para /admin: fuente / campaña, o «sin campaña»", () => {
    expect(campaignLabel({ source: "google", campaign: "costeo-dic26" })).toBe("google / costeo-dic26")
    // Cada anuncio por separado (utm_content), para decidir cuál sigue.
    expect(campaignLabel({ source: "google", campaign: "costeo-dic26", content: "calculadora" })).toBe("google / costeo-dic26 / calculadora")
    expect(campaignLabel({ source: "instagram", campaign: "costeo-dic26", content: "reel1" })).toBe("instagram / costeo-dic26 / reel1")
    expect(campaignLabel({ source: "meta", campaign: null })).toBe("meta")
    expect(campaignLabel(null)).toBe("(sin campaña)")
  })
})

describe("campaña vencida", () => {
  const now = new Date("2026-12-11T12:00:00Z")
  const stored = (daysAgo: number) =>
    sanitizeAcquisition({ source: "google", medium: "cpc", campaign: "costeo-dic26", at: new Date(now.getTime() - daysAgo * 86_400_000).toISOString() })

  it("dentro de los 90 días se usa al registrarse", () => {
    expect(freshAcquisition(stored(89), now)?.campaign).toBe("costeo-dic26")
  })

  it("después de 90 días ya no llega al registro", () => {
    expect(freshAcquisition(stored(ACQUISITION_TTL_DAYS + 1), now)).toBeNull()
  })

  it("sin campaña guardada, nada", () => {
    expect(freshAcquisition(null, now)).toBeNull()
  })
})
