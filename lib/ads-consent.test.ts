import { beforeEach, describe, expect, it } from "vitest"
import {
  ADS_CONSENT_KEY,
  GTM_ID,
  isAdsRoute,
  readAdsConsent,
  saveAdsConsent,
  shouldAskAdsConsent,
  shouldLoadAdsTag,
  trackSignupConversion,
} from "./ads-consent"

describe("etiqueta de Google Ads solo con permiso (docs/420)", () => {
  beforeEach(() => {
    localStorage.clear()
    delete (window as unknown as { dataLayer?: unknown[] }).dataLayer
  })

  it("solo en el sitio público y en el registro, nunca dentro de la app", () => {
    for (const p of ["/", "/planes", "/recursos/como-calcular-food-cost-restaurante", "/calculadora-food-cost", "/signup", "/signup/payment", "/login", "/para/reposteria", "/resenas", "/aviso-de-responsabilidad"]) {
      expect(isAdsRoute(p)).toBe(true)
    }
    for (const p of ["/dashboard", "/ingredientes", "/ficha-tecnica/abc", "/admin", "/business/x", "/bienvenida"]) {
      expect(isAdsRoute(p)).toBe(false)
    }
  })

  it("sin respuesta: se pregunta y no se carga nada", () => {
    expect(readAdsConsent()).toBeNull()
    expect(shouldAskAdsConsent("/", null)).toBe(true)
    expect(shouldLoadAdsTag("/", null)).toBe(false)
  })

  it("dentro de la app no se pregunta ni se carga, aunque haya aceptado", () => {
    expect(shouldAskAdsConsent("/dashboard", null)).toBe(false)
    expect(shouldLoadAdsTag("/dashboard", "granted")).toBe(false)
  })

  it("rechazar: no se vuelve a preguntar y no se carga", () => {
    saveAdsConsent("denied")
    expect(readAdsConsent()).toBe("denied")
    expect(shouldAskAdsConsent("/", "denied")).toBe(false)
    expect(shouldLoadAdsTag("/", "denied")).toBe(false)
  })

  it("aceptar: se carga en el sitio público", () => {
    saveAdsConsent("granted")
    expect(readAdsConsent()).toBe("granted")
    expect(shouldLoadAdsTag("/planes", "granted")).toBe(true)
  })

  it("un valor raro guardado cuenta como sin respuesta", () => {
    localStorage.setItem(ADS_CONSENT_KEY, "quizas")
    expect(readAdsConsent()).toBeNull()
  })

  it("el registro solo se cuenta para Google si la persona aceptó", () => {
    trackSignupConversion()
    expect((window as unknown as { dataLayer?: unknown[] }).dataLayer).toBeUndefined()

    saveAdsConsent("granted")
    trackSignupConversion()
    expect((window as unknown as { dataLayer: unknown[] }).dataLayer).toContainEqual({ event: "sign_up" })
  })

  it("el contenedor es el de la cuenta de Google Ads", () => {
    expect(GTM_ID).toMatch(/^GTM-[A-Z0-9]+$/)
  })
})
