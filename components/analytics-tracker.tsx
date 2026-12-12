"use client"

import { useEffect, useRef } from "react"
import { usePathname } from "next/navigation"
import { useLanguage } from "@/contexts/language-context"
import { rememberAcquisition, syncAcquisitionToAccount } from "@/lib/acquisition-store"

/**
 * Analíticas propias, guardadas en Supabase (ver docs/67 y app/api/track/route.ts) —
 * un `fetch` en cada cambio de ruta, en segundo plano, sin bloquear nada. No manda
 * nada para /admin, para no contaminar las estadísticas con las propias visitas del
 * dueño a su panel.
 */
/**
 * docs/409: la vista se manda cuando el idioma ya está detectado (si no, la primera vista de cada
 * visita salía en el «es» provisional) y una sola vez por página.
 */
export function shouldSendPageView(pathname: string | null, languageReady: boolean, lastSent: string | null): boolean {
  if (!pathname || pathname.startsWith("/admin")) return false
  return languageReady && pathname !== lastSent
}

export function AnalyticsTracker() {
  const pathname = usePathname()
  const { language, languageReady } = useLanguage()
  const lastSent = useRef<string | null>(null)

  useEffect(() => {
    if (!shouldSendPageView(pathname, languageReady, lastSent.current)) return
    lastSent.current = pathname
    // Campaña de llegada (docs/383): se guarda si el enlace trae utm, y se copia a una cuenta nueva.
    rememberAcquisition(window.location.search, pathname)
    void syncAcquisitionToAccount()
    fetch("/api/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // keepalive: el navegador puede terminar de mandar esto aunque la persona ya
      // haya navegado a la siguiente página antes de que la respuesta vuelva.
      keepalive: true,
      body: JSON.stringify({
        path: pathname,
        language,
        referrer: typeof document !== "undefined" ? document.referrer || null : null,
      }),
    }).catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, languageReady])

  return null
}
