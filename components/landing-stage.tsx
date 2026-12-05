"use client"

/**
 * Escenario fijo de la portada (docs/372, opción B elegida por el dueño): «que sepan cómo se ve
 * y qué hace la app realmente, en computadora y celular». Cada parada es un problema del chef:
 * qué pasa hoy y qué cambia con GastroMetrics, con su plan (docs/257).
 *
 * - Computadora (lg+): el texto pasa a la izquierda y a la derecha queda fijo un escenario con
 *   laptop + celular; la pantalla cambia según la parada que está en medio de la pantalla
 *   (IntersectionObserver, no eventos de scroll) y un punto «toca» donde está la acción.
 * - Celular y tableta: cada parada trae su pantalla arriba y el texto abajo, sin nada fijo.
 * - Con «reducir movimiento»: sin transiciones, sin recorrido del celular y sin punto.
 *
 * Es también «Un solo ecosistema» (docs/330): las 5 paradas son sus 5 bloques, con su plan.
 * Las capturas salen de manual/scripts/landing-media.mjs, en el idioma de la página y con el
 * color base (Naranja Brasa), sin tutoriales encima.
 */

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { GmFinance, GmImport, GmInventory, GmSales, GmTechSheet, type GmIcon } from "@/components/icons/gm-icons"
import { SectionHeading } from "@/components/marketing-ui"
import { LaptopFrame, PhoneFrame, PhoneScreen, mediaLang, useReducedMotion } from "@/components/landing-showcase"
import { useLanguage } from "@/contexts/language-context"
import type { TranslationKey } from "@/lib/i18n/translations"

export type StopId = "prices" | "import" | "inventory" | "pos" | "reports"

interface Stop {
  id: StopId
  /** id de ancla en la página (el botón de importar de la portada lleva a #importar). */
  anchor?: string
  icon: GmIcon
  desk: string
  phone: string
  path: string
  plan: TranslationKey
  href: string
  /** Dónde «toca» el punto en la laptop, en % del ancho y del alto. */
  tap: [number, number]
}

export const STOPS: Stop[] = [
  { id: "prices", icon: GmTechSheet, desk: "mis-recetas", phone: "precio", path: "mis-recetas", plan: "eco_node2_plan", href: "/caracteristicas/fichas-tecnicas", tap: [30, 46] },
  { id: "import", anchor: "importar", icon: GmImport, desk: "importar", phone: "importar", path: "ingredientes", plan: "landing_import_note", href: "/caracteristicas/ingredientes-inventario", tap: [58, 40] },
  { id: "inventory", icon: GmInventory, desk: "inventario", phone: "inventario", path: "inventario", plan: "eco_node3_plan", href: "/caracteristicas/ordenes-compra", tap: [72, 52] },
  { id: "pos", icon: GmSales, desk: "pos", phone: "pos", path: "salon", plan: "eco_node4_plan", href: "/caracteristicas/ventas-pos", tap: [44, 38] },
  { id: "reports", icon: GmFinance, desk: "reportes", phone: "reportes", path: "estadisticas", plan: "eco_node5_plan", href: "/caracteristicas/finanzas", tap: [50, 30] },
]

/** true desde lg (1024 px), donde está el escenario fijo. */
function useIsLarge() {
  const [large, setLarge] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)")
    const update = () => setLarge(mq.matches)
    update()
    mq.addEventListener("change", update)
    return () => mq.removeEventListener("change", update)
  }, [])
  return large
}

const stopKey = (id: StopId, part: "label" | "problem" | "today" | "with") => `landing_stop_${id}_${part}` as TranslationKey
/** La parada de importar se titula «Trae lo que ya tienes», como pide docs/256 (la portada lo dice antes de «Cómo funciona»). */
const key = (id: StopId, part: "label" | "problem" | "today" | "with"): TranslationKey =>
  id === "import" && part === "label" ? "landing_import_kicker" : stopKey(id, part)

function StopText({ stop, active }: { stop: Stop; active: boolean }) {
  const { t } = useLanguage()
  const Icon = stop.icon
  return (
    <div className={"space-y-4 transition-opacity duration-500 gm-anim " + (active ? "lg:opacity-100" : "lg:opacity-45")}>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="inline-flex items-center gap-2 text-sm font-semibold text-primary">
          <Icon className="h-5 w-5" aria-hidden="true" />
          {t(key(stop.id, "label"))}
        </span>
        <span className="text-xs font-medium text-text-3">{t(stop.plan)}</span>
      </p>
      <h3 className="text-2xl md:text-[28px] font-semibold tracking-[-0.03em] text-foreground leading-[1.15] text-balance">{t(key(stop.id, "problem"))}</h3>
      <dl className="space-y-3">
        <div className="rounded-xl border border-hairline bg-card p-4">
          <dt className="text-xs font-semibold text-text-4">{t("landing_stage_today")}</dt>
          <dd className="mt-1 text-sm text-text-3 leading-relaxed">{t(key(stop.id, "today"))}</dd>
        </div>
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-4">
          <dt className="text-xs font-semibold text-primary">{t("landing_stage_with")}</dt>
          <dd className="mt-1 text-sm text-foreground leading-relaxed">{t(key(stop.id, "with"))}</dd>
        </div>
      </dl>
      <Link href={stop.href} className="inline-flex items-center gap-1 text-sm font-medium text-foreground hover:text-primary">
        {t("eco_node_more")} <ArrowRight className="h-3.5 w-3.5" />
      </Link>
    </div>
  )
}

/** Pantalla de una parada en celular/tableta: se carga al acercarse y el teléfono se recorre solo mientras se ve. */
function InlineMedia({ stop, lang, alt, reduced }: { stop: Stop; lang: string; alt: string; reduced: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === "undefined") {
      setNear(true)
      return
    }
    const nearIo = new IntersectionObserver(([e]) => e.isIntersecting && setNear(true), { rootMargin: "600px 0px" })
    const visIo = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.3 })
    nearIo.observe(el)
    visIo.observe(el)
    return () => {
      nearIo.disconnect()
      visIo.disconnect()
    }
  }, [])
  return (
    <div ref={ref} className="lg:hidden">
      {/* Tableta: la laptop; teléfono: el celular (cada uno descarga solo su captura). */}
      <div className="hidden md:block">
        <LaptopFrame url={`gastrometrics.org/${stop.path}`}>
          {near && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/landing/${lang}/desk-${stop.desk}.webp`} alt={alt} width={1800} height={1125} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover object-top" />
          )}
        </LaptopFrame>
      </div>
      <div className="md:hidden mx-auto w-[min(72vw,270px)]">
        <PhoneFrame>
          {near && (
            <PhoneScreen
              src={`/landing/${lang}/phone-${stop.phone}.webp`}
              alt={alt}
              play={visible && !reduced}
              loop
              duration={9000}
              navSrc={`/landing/${lang}/phone-nav-${stop.phone}.webp`}
            />
          )}
        </PhoneFrame>
      </div>
    </div>
  )
}

export function LandingStage() {
  const { t, language } = useLanguage()
  const lang = mediaLang(language)
  const reduced = useReducedMotion()
  const isLarge = useIsLarge()
  const [active, setActive] = useState(0)
  const [seen, setSeen] = useState<Set<number>>(() => new Set([0]))
  const listRef = useRef<HTMLOListElement>(null)

  // La parada activa es la que cruza la franja del medio de la pantalla.
  useEffect(() => {
    const items = listRef.current?.querySelectorAll<HTMLElement>("[data-stop]")
    if (!items || typeof IntersectionObserver === "undefined") return
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.index))
      },
      { rootMargin: "-45% 0px -45% 0px" },
    )
    items.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [])

  // Se descargan la pantalla activa y la siguiente; las ya vistas se quedan (sin parpadeo al volver).
  useEffect(() => {
    setSeen((prev) => (prev.has(active) && prev.has(active + 1) ? prev : new Set([...prev, active, Math.min(active + 1, STOPS.length - 1)])))
  }, [active])

  const label = (s: Stop) => t(key(s.id, "label"))
  const alt = (s: Stop) => t("landing_stage_screen_alt").replace("{screen}", label(s))
  const current = STOPS[active]
  const showDesk = isLarge // el escenario fijo solo existe desde lg: nada se descarga en pantallas chicas

  return (
    <section id="ecosistema" className="scroll-mt-24 bg-canvas-alt border-y border-hairline">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 md:px-10 py-16 md:py-24 space-y-12">
        <SectionHeading kicker={t("eco_kicker")} title={t("eco_title")} subtitle={t("eco_subtitle")} center />

        <div className="lg:grid lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-14">
          <ol ref={listRef} className="space-y-16 lg:space-y-0">
            {STOPS.map((s, i) => (
              <li
                key={s.id}
                id={s.anchor}
                data-stop={s.id}
                data-index={i}
                className="scroll-mt-24 space-y-6 lg:min-h-[78vh] lg:flex lg:flex-col lg:justify-center lg:space-y-0"
              >
                <InlineMedia stop={s} lang={lang} alt={alt(s)} reduced={reduced} />
                <StopText stop={s} active={i === active} />
              </li>
            ))}
          </ol>

          {/* Escenario fijo (solo computadora). */}
          <div className="hidden lg:block" aria-live="polite">
            <div className="sticky top-24 flex h-[calc(100vh-8rem)] max-h-[720px] items-center">
              <div className="relative w-full pr-10 pb-10">
                <LaptopFrame url={`gastrometrics.org/${current.path}`}>
                  {showDesk &&
                    STOPS.map((s, i) =>
                      seen.has(i) ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={s.id}
                          src={`/landing/${lang}/desk-${s.desk}.webp`}
                          alt={i === active ? alt(s) : ""}
                          aria-hidden={i !== active}
                          width={1800}
                          height={1125}
                          loading={i === 0 ? "eager" : "lazy"}
                          decoding="async"
                          className="gm-anim absolute inset-0 h-full w-full object-cover object-top transition-opacity duration-500 ease-out"
                          style={{ opacity: i === active ? 1 : 0 }}
                        />
                      ) : null,
                    )}
                  {!reduced && (
                    <span
                      key={current.id}
                      aria-hidden="true"
                      className="gm-anim gm-tap pointer-events-none absolute h-7 w-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary bg-primary/25"
                      style={{ left: `${current.tap[0]}%`, top: `${current.tap[1]}%` }}
                    />
                  )}
                </LaptopFrame>
                <div className="absolute bottom-0 right-0 w-[150px] xl:w-[170px] z-10">
                  <PhoneFrame>
                    {showDesk &&
                      STOPS.map((s, i) =>
                        seen.has(i) ? (
                          <div key={s.id} className="gm-anim absolute inset-0 transition-opacity duration-500" style={{ opacity: i === active ? 1 : 0 }} aria-hidden={i !== active}>
                            <PhoneScreen
                              src={`/landing/${lang}/phone-${s.phone}.webp`}
                              alt={i === active ? alt(s) : ""}
                              play={i === active && !reduced}
                              loop
                              duration={9000}
                              navSrc={`/landing/${lang}/phone-nav-${s.phone}.webp`}
                            />
                          </div>
                        ) : null,
                      )}
                  </PhoneFrame>
                </div>
              </div>
            </div>
          </div>
        </div>

        <p className="text-center text-xs text-text-4">{t("landing_stage_example_note")}</p>
      </div>
    </section>
  )
}
