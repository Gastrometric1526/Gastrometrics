"use client"

/**
 * Pantalla para un error que la app no esperaba (docs/444). Antes no había ninguna y la pantalla
 * quedaba en blanco. Si el error es un archivo que no cargó, se recupera sola (lib/new-version.ts).
 * No usa contextos ni estilos de la app: también se muestra cuando esos son los que fallaron.
 */

import { useEffect, useState } from "react"
import { isChunkError } from "@/lib/new-version"
import { RECOVERY_TEXTS, type RecoveryLanguage } from "@/lib/new-version-texts"

export function ErrorScreen({ error }: { error: Error }) {
  const [lang, setLang] = useState<RecoveryLanguage>("es")
  const [reloading, setReloading] = useState(false)
  useEffect(() => {
    console.error("[ErrorScreen]", error)
    try {
      const saved = localStorage.getItem("app_language") ?? navigator.language.slice(0, 2)
      if (saved in RECOVERY_TEXTS) setLang(saved as RecoveryLanguage)
    } catch {
      // Sin acceso al almacenamiento: queda en español.
    }
    if (isChunkError(error)) setReloading(window.__gmRecover?.() === "reload")
    document.querySelector("[data-gm-recovery]")?.remove()
  }, [error])
  if (reloading) return null
  const t = RECOVERY_TEXTS[lang]
  const button = { minHeight: 44, padding: "0 20px", borderRadius: 6, font: "600 15px system-ui, sans-serif", cursor: "pointer" } as const
  return (
    <div role="alert" data-gm-error-screen="" style={{ maxWidth: 460, margin: "18vh auto 0", padding: 24, textAlign: "center", fontFamily: "var(--font-sans, system-ui), sans-serif" }}>
      <h1 style={{ margin: 0, fontSize: 22, fontWeight: 600, lineHeight: 1.25 }}>{isChunkError(error) ? t.title : t.errorTitle}</h1>
      <p style={{ margin: "8px 0 20px", fontSize: 15, lineHeight: 1.5 }}>{t.errorBody}</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
        <button type="button" onClick={() => window.location.reload()} style={{ ...button, border: 0, background: "hsl(var(--primary,14 87% 54%))", color: "hsl(var(--primary-foreground,60 9.1% 97.8%))" }}>
          {t.reload}
        </button>
        <button type="button" onClick={() => window.location.assign("/")} style={{ ...button, border: "1px solid currentColor", background: "transparent", color: "inherit" }}>
          {t.home}
        </button>
      </div>
    </div>
  )
}
