"use client"

/**
 * Fondo de la portada (docs/418, pedido del dueño): «las imágenes de la aplicación siendo usada
 * como el fondo completo, difuminado, que se note lo que es pero que las personas puedan ir
 * viendo». Pantallas reales (las mismas capturas de public/landing/{idioma}/) que se cambian solas
 * con un acercamiento lento; en computadora las de computadora y en el celular las de celular.
 *
 * Peso: solo imágenes webp (60–130 KB), sin videos. La primera carga con la página; las demás
 * se montan después de 2.5 s. Se detiene fuera de la vista o con la pestaña oculta. Con «reducir
 * movimiento» se queda la primera, quieta. Todo es decorativo (aria-hidden): el texto encima
 * se lee sobre un velo del color del papel.
 */

import { useEffect, useRef, useState } from "react"
import { useLanguage } from "@/contexts/language-context"
import { mediaLang, useReducedMotion } from "@/components/landing-showcase"

export const BACKDROP_SCREENS = ["importar", "ficha", "mis-recetas", "dashboard", "menus"] as const
const EVERY_MS = 5000

export function LandingHeroBackdrop() {
  const { language } = useLanguage()
  const lang = mediaLang(language)
  const reduced = useReducedMotion()
  const ref = useRef<HTMLDivElement>(null)
  const [mounted, setMounted] = useState(1)
  const [active, setActive] = useState(0)
  const [visible, setVisible] = useState(true)

  useEffect(() => {
    if (reduced) return
    const timer = window.setTimeout(() => setMounted(BACKDROP_SCREENS.length), 2500)
    return () => window.clearTimeout(timer)
  }, [reduced])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0 })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (reduced || !visible || mounted < BACKDROP_SCREENS.length) return
    const id = window.setInterval(() => {
      if (!document.hidden) setActive((a) => (a + 1) % BACKDROP_SCREENS.length)
    }, EVERY_MS)
    return () => window.clearInterval(id)
  }, [reduced, visible, mounted])

  return (
    <div ref={ref} aria-hidden="true" className="absolute inset-0 overflow-hidden" data-testid="hero-backdrop">
      {BACKDROP_SCREENS.slice(0, mounted).map((screen, i) => {
        const on = i === active
        return (
          <picture key={`${lang}-${screen}`}>
            <source media="(min-width: 768px)" srcSet={`/landing/${lang}/desk-${screen}.webp`} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/landing/${lang}/phone-${screen}.webp`}
              alt=""
              decoding="async"
              loading={i === 0 ? "eager" : "lazy"}
              className="gm-anim absolute inset-0 h-full w-full object-cover object-top blur-[3px]"
              style={{
                opacity: on ? 1 : 0,
                transform: on && !reduced ? "scale(1.12)" : "scale(1.04)",
                transition: "opacity 1.6s ease, transform 7s linear",
              }}
            />
          </picture>
        )
      })}
      {/* Velo del color del papel: más fuerte al centro, donde va el texto. */}
      <div className="absolute inset-0 bg-background/50" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_55%_at_50%_45%,hsl(var(--background)/0.84),hsl(var(--background)/0.5)_75%,hsl(var(--background)/0.3))]" />
      <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-b from-transparent to-background" />
    </div>
  )
}
