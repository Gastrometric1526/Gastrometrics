"use client"

/**
 * Piezas de la app real en las páginas públicas: marcos de laptop y celular, la pantalla alta de
 * celular que se recorre sola (PhoneScreen) y el idioma de las capturas (mediaLang). Las capturas
 * viven en public/landing/{idioma}/ y salen de manual/scripts/landing-media.mjs.
 *
 * El recorrido por pestañas, la historia de precios y «en contexto» (docs/193) se reemplazaron
 * por el escenario fijo de la portada (components/landing-stage.tsx, docs/372).
 *
 * Movimiento solo con transform/opacity; con «reducir movimiento» del sistema no hay animaciones
 * (globals.css, clase gm-anim).
 */

import { useEffect, useRef, useState, type CSSProperties } from "react"
import type { LanguageCode } from "@/lib/i18n/translations"

// ─── utilidades ──────────────────────────────────────────────────────────────

const LANDING_LANGS: LanguageCode[] = ["es", "en", "da", "fr", "pt", "zh"]
export const mediaLang = (lang: LanguageCode) => (LANDING_LANGS.includes(lang) ? lang : "es")

export function useReducedMotion() {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
    const update = () => setReduced(mq.matches)
    update()
    mq.addEventListener("change", update)
    return () => mq.removeEventListener("change", update)
  }, [])
  return reduced
}

// ─── marcos de dispositivo ──────────────────────────────────────────────────

export function LaptopFrame({ children, url }: { children: React.ReactNode; url: string }) {
  return (
    <div className="rounded-[18px] border border-hairline bg-card shadow-[0_30px_80px_-30px_rgba(15,23,42,0.35)] overflow-hidden">
      <div className="flex items-center gap-2 px-4 h-9 border-b border-hairline bg-canvas-alt">
        <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
        <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
        <div className="ml-3 flex-1 max-w-sm h-5 rounded-md bg-card border border-hairline text-[11px] text-text-4 flex items-center px-2 truncate">{url}</div>
      </div>
      <div className="relative aspect-[16/10] bg-white overflow-hidden">{children}</div>
    </div>
  )
}

export function PhoneFrame({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`relative rounded-[2.4rem] bg-neutral-900 p-[7px] shadow-[0_30px_60px_-20px_rgba(15,23,42,0.45)] ${className}`}>
      <div className="relative aspect-[390/844] rounded-[2rem] overflow-hidden bg-white">
        {children}
        <div className="absolute top-2 left-1/2 -translate-x-1/2 h-[18px] w-[34%] rounded-full bg-neutral-900" aria-hidden="true" />
      </div>
    </div>
  )
}

/** Captura alta de celular que el teléfono recorre sola hacia abajo (como si alguien la usara). */
export function PhoneScreen({
  src,
  alt,
  play,
  duration,
  navSrc,
  paused = false,
  loop = false,
}: {
  src: string
  alt: string
  play: boolean
  duration: number
  navSrc?: string
  /** Congela el recorrido donde va (no lo reinicia); al quitarlo sigue desde ahí. */
  paused?: boolean
  /** Baja y vuelve a subir sin parar mientras se vea. */
  loop?: boolean
}) {
  const boxRef = useRef<HTMLDivElement>(null)
  const imgRef = useRef<HTMLImageElement>(null)
  const [travel, setTravel] = useState(0)
  const measure = () => {
    const box = boxRef.current
    const img = imgRef.current
    if (!box || !img) return
    setTravel(Math.max(0, img.clientHeight - box.clientHeight))
  }
  useEffect(() => {
    measure()
    window.addEventListener("resize", measure)
    return () => window.removeEventListener("resize", measure)
  }, [src])
  const style = {
    "--gm-travel": `-${travel}px`,
    animation: play && travel > 0 ? `gm-phone-scroll ${duration}ms ease-in-out ${loop ? "infinite alternate" : "forwards"}` : undefined,
    animationPlayState: paused ? "paused" : "running",
  } as CSSProperties
  return (
    <div ref={boxRef} className="absolute inset-0 overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        onLoad={measure}
        className="gm-anim block w-full h-auto pt-6 will-change-transform"
        style={style}
        decoding="async"
      />
      {navSrc && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={navSrc} alt="" aria-hidden="true" className="absolute bottom-0 left-0 w-full h-auto" decoding="async" />
      )}
    </div>
  )
}
