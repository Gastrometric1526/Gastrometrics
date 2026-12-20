"use client"

/**
 * Aviso de cookies de publicidad y carga de la etiqueta de Google Ads (docs/420).
 * La regla (dónde se pregunta, cuándo se carga) vive en lib/ads-consent.ts.
 */
import { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/contexts/language-context"
import {
  ADS_CONSENT_EVENT,
  GTM_ID,
  readAdsConsent,
  saveAdsConsent,
  shouldAskAdsConsent,
  shouldLoadAdsTag,
  type AdsConsent,
} from "@/lib/ads-consent"

function loadGoogleTag() {
  const w = window as unknown as { dataLayer?: unknown[]; __gmGtmLoaded?: boolean; gtag?: (...a: unknown[]) => void }
  if (w.__gmGtmLoaded) return
  w.__gmGtmLoaded = true
  w.dataLayer = w.dataLayer || []
  w.gtag = function gtag() {
    // gtag necesita el objeto `arguments`, no un arreglo.
    // eslint-disable-next-line prefer-rest-params
    w.dataLayer!.push(arguments)
  }
  // Solo medir: sin anuncios personalizados con estos datos.
  w.gtag("consent", "default", {
    ad_storage: "granted",
    ad_user_data: "granted",
    ad_personalization: "denied",
    analytics_storage: "granted",
  })
  w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" })
  const s = document.createElement("script")
  s.async = true
  s.src = `https://www.googletagmanager.com/gtm.js?id=${GTM_ID}`
  document.head.appendChild(s)
}

export function AdsConsent() {
  const pathname = usePathname()
  const { t } = useLanguage()
  const [consent, setConsent] = useState<AdsConsent | null | undefined>(undefined)

  useEffect(() => {
    const sync = () => setConsent(readAdsConsent())
    sync()
    window.addEventListener(ADS_CONSENT_EVENT, sync)
    return () => window.removeEventListener(ADS_CONSENT_EVENT, sync)
  }, [])

  useEffect(() => {
    if (consent !== undefined && shouldLoadAdsTag(pathname, consent)) loadGoogleTag()
  }, [consent, pathname])

  if (consent === undefined || !shouldAskAdsConsent(pathname, consent)) return null

  return (
    <div
      role="dialog"
      aria-label={t("ads_consent_title")}
      data-testid="ads-consent"
      className="fixed inset-x-3 bottom-3 z-[60] mx-auto max-w-lg rounded-xl border border-border bg-card p-3 text-card-foreground shadow-lg sm:p-4 sm:inset-x-auto sm:left-6 sm:bottom-6"
    >
      <p className="text-sm font-semibold">{t("ads_consent_title")}</p>
      <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
        {t("ads_consent_body")}{" "}
        <Link href="/politica-privacidad" className="underline underline-offset-2 hover:text-foreground">
          {t("ads_consent_policy")}
        </Link>
      </p>
      <div className="mt-2 flex gap-2 [&>*]:flex-1 sm:mt-3 sm:justify-end sm:[&>*]:flex-none">
        <Button variant="outline" size="sm" onClick={() => saveAdsConsent("denied")} data-testid="ads-consent-reject">
          {t("ads_consent_reject")}
        </Button>
        <Button size="sm" onClick={() => saveAdsConsent("granted")} data-testid="ads-consent-accept">
          {t("ads_consent_accept")}
        </Button>
      </div>
    </div>
  )
}
