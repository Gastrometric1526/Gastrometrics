/**
 * Etiqueta de Google Ads solo con permiso (docs/420).
 *
 * - Se pregunta solo en el sitio público y en el registro (`isAdsRoute`), nunca dentro de la app.
 * - La etiqueta (Google Tag Manager) se carga solo si la persona aceptó; si rechaza o no
 *   contesta, no se carga nada de Google.
 * - El registro se cuenta para Google (`sign_up`) solo con el permiso dado.
 * - La respuesta se guarda en este navegador; «Cookies» en el pie de página la vuelve a pedir.
 *
 * Si cambia lo que hace la etiqueta, cambiar también la Política de Privacidad (secciones 2, 4 y 9).
 */
import { isMarketingRoute } from "@/lib/theme-boot"

/** Contenedor de Google Tag Manager de la cuenta de Google Ads (es público: va en el HTML). */
export const GTM_ID = "GTM-5XQ3K86K"

export const ADS_CONSENT_KEY = "gm_ads_consent_v1"
/** Evento del navegador: cambió la respuesta o se pidió volver a preguntar. */
export const ADS_CONSENT_EVENT = "gm-ads-consent"

export type AdsConsent = "granted" | "denied"

const AUTH_ROUTES = [/^\/signup(\/|$)/, /^\/login$/, /^\/para(\/|$)/, /^\/resenas$/, /^\/aviso-de-responsabilidad$/]

export function isAdsRoute(pathname: string | null | undefined): boolean {
  if (!pathname) return false
  return isMarketingRoute(pathname) || AUTH_ROUTES.some((r) => r.test(pathname))
}

export function readAdsConsent(): AdsConsent | null {
  try {
    const v = localStorage.getItem(ADS_CONSENT_KEY)
    return v === "granted" || v === "denied" ? v : null
  } catch {
    return null
  }
}

export function saveAdsConsent(choice: AdsConsent): void {
  try {
    localStorage.setItem(ADS_CONSENT_KEY, choice)
  } catch {
    /* sin almacenamiento: se vuelve a preguntar la próxima vez */
  }
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(ADS_CONSENT_EVENT))
}

/** Volver a mostrar el aviso (enlace «Cookies» del pie de página). */
export function reopenAdsConsent(): void {
  try {
    localStorage.removeItem(ADS_CONSENT_KEY)
  } catch {
    /* nada */
  }
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(ADS_CONSENT_EVENT))
}

export function shouldAskAdsConsent(pathname: string | null | undefined, consent: AdsConsent | null): boolean {
  return consent === null && isAdsRoute(pathname)
}

export function shouldLoadAdsTag(pathname: string | null | undefined, consent: AdsConsent | null): boolean {
  return consent === "granted" && isAdsRoute(pathname)
}

/** Cuenta la cuenta nueva como conversión de Google Ads, solo si la persona aceptó. */
export function trackSignupConversion(): void {
  if (typeof window === "undefined" || readAdsConsent() !== "granted") return
  const w = window as unknown as { dataLayer?: unknown[] }
  w.dataLayer = w.dataLayer || []
  w.dataLayer.push({ event: "sign_up" })
}
