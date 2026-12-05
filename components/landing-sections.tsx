"use client"

/**
 * Secciones de la landing rediseñada (docs/196). Cada una responde una pregunta del visitante,
 * en el orden en que se la hace: ¿qué es? (portada) → ¿por qué me importa? (la fuga) →
 * ¿cómo funciona? (3 pasos) → ¿qué arriesgo? (sin riesgo + fundador); el bento y el bloque de importar
 * se reemplazaron por el escenario de la portada (components/landing-stage.tsx, docs/372)
 * → ¿empiezo? (cierre). Movimiento solo con transform/opacity, al entrar en pantalla, y nada
 * con «reducir movimiento» (clase gm-anim).
 */

import Link from "next/link"
import {
  ArrowRight,
  Gift,
  CreditCard,
  ShieldCheck,
  LifeBuoy,
  Languages,
  Coins,
  Smartphone,
  ChefHat,
  ArrowDown,
  CheckCircle2,
  Upload,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { AnimatedNumber } from "@/components/animated-number"
import { useLanguage } from "@/contexts/language-context"
import { PhoneFrame, PhoneScreen, mediaLang } from "@/components/landing-showcase"
import type { TranslationKey } from "@/lib/i18n/translations"
import { TRUSTPILOT_URL } from "@/lib/site-links"
import { SectionHeading, reveal, useInViewOnce } from "@/components/marketing-ui"

// ─── Franja de confianza ────────────────────────────────────────────────────

export function LandingTrustStrip() {
  const { t } = useLanguage()
  const items = [
    { icon: Gift, text: t("landing_hero_micro_free") },
    { icon: CreditCard, text: t("landing_hero_micro_nocard") },
    { icon: Upload, text: t("landing_trust_import") },
    { icon: Languages, text: t("landing_hero_micro_langs") },
    { icon: Coins, text: t("landing_trust_currencies") },
    { icon: Smartphone, text: t("landing_hero_micro_app") },
  ]
  return (
    <div className="border-y border-hairline bg-canvas-alt">
      <ul className="max-w-[1200px] mx-auto px-4 sm:px-6 md:px-10 py-4 flex flex-wrap items-center justify-center gap-x-7 gap-y-2.5">
        {items.map((i) => (
          <li key={i.text} className="flex items-center gap-2 text-sm text-text-3">
            <i.icon className="h-4 w-4 text-primary" />
            {i.text}
          </li>
        ))}
      </ul>
    </div>
  )
}

// ─── La fuga invisible (cifras con fuente) ──────────────────────────────────

export function LandingProblem() {
  const { t } = useLanguage()
  const [ref, seen] = useInViewOnce<HTMLElement>()
  const stats = [
    { value: 42, prefix: "", suffix: "%", desc: "landing_stat1_desc", source: "landing_stat1_source" },
    { value: 35, prefix: "+", suffix: "%", desc: "landing_stat2_desc", source: "landing_stat2_source" },
    { value: 7, prefix: "$", suffix: "", desc: "landing_stat3_desc", source: "landing_stat3_source" },
  ] as const
  return (
    <section ref={ref} className="max-w-[1200px] mx-auto px-4 sm:px-6 md:px-10 py-16 md:py-24 space-y-10">
      <SectionHeading kicker={t("landing_leak_kicker")} title={t("landing_leak_title")} subtitle={t("landing_problem_subtitle")} />
      <div className="grid gap-4 md:grid-cols-3">
        {stats.map((s, i) => (
          <div key={s.desc} {...reveal(seen, i * 120)}>
            <div className="h-full rounded-2xl border border-hairline bg-card p-6 space-y-3">
              {seen ? (
                <AnimatedNumber
                  value={s.value}
                  prefix={s.prefix}
                  suffix={s.suffix}
                  className="block text-5xl font-semibold tracking-[-0.04em] text-primary tabular-nums"
                />
              ) : (
                // Antes de aparecer, la tarjeta está oculta; el texto ya lleva la cifra real (docs/329).
                <span className="block text-5xl font-semibold text-primary">{`${s.prefix}${s.value}${s.suffix}`}</span>
              )}
              <p className="text-foreground leading-snug">{t(s.desc)}</p>
              <p className="text-xs text-text-4">{t(s.source)}</p>
            </div>
          </div>
        ))}
      </div>
      {/* Dónde se va el dinero (las 4 fugas) lo cuentan ahora las paradas del escenario (docs/372). */}
    </section>
  )
}

// ─── Cómo funciona: 3 pasos con mini animación ──────────────────────────────

/** Pantalla real del celular, que baja y sube sola sin parar (no se reinicia al hacer scroll). */
function StepPhone({ on, screen }: { on: boolean; screen: string }) {
  const { language } = useLanguage()
  const lang = mediaLang(language)
  return (
    <div className="relative h-56 overflow-hidden rounded-xl bg-canvas-alt border border-hairline">
      <div className="absolute left-1/2 top-4 w-[150px] -translate-x-1/2">
        <PhoneFrame className="!p-[5px] !rounded-[1.6rem]">
          {on && <PhoneScreen src={`/landing/${lang}/phone-${screen}.webp`} alt="" play={on} loop duration={7000} navSrc={`/landing/${lang}/phone-nav-${screen}.webp`} />}
        </PhoneFrame>
      </div>
    </div>
  )
}

/** El PDF real de la Ficha Técnica (capturado de la app en cada idioma). */
function StepPdf({ on }: { on: boolean }) {
  const { language } = useLanguage()
  const lang = mediaLang(language)
  return (
    <div className="relative h-56 overflow-hidden rounded-xl bg-canvas-alt border border-hairline">
      {on && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`/landing/${lang}/pdf-ficha.webp`}
          alt=""
          loading="lazy"
          decoding="async"
          className={"gm-anim absolute left-1/2 top-5 w-[92%] -translate-x-1/2 rounded-md border border-hairline bg-white shadow-lg transition-all duration-1000 ease-out " + (on ? "opacity-100 translate-y-0 rotate-[-1.5deg]" : "opacity-0 translate-y-6")}
        />
      )}
    </div>
  )
}

const StepImport = ({ on }: { on: boolean }) => <StepPhone on={on} screen="ingredientes" />
const StepRecipe = ({ on }: { on: boolean }) => <StepPhone on={on} screen="ficha" />
const StepProfit = ({ on }: { on: boolean }) => <StepPdf on={on} />

export function LandingHowItWorks() {
  const { t } = useLanguage()
  const [ref, seen] = useInViewOnce<HTMLElement>(0.2)
  const steps = [
    { title: "landing_step1_title", desc: "landing_step1_desc", time: "landing_step1_time", Visual: StepImport },
    { title: "landing_step2_title", desc: "landing_step2_desc", time: "landing_step2_time", Visual: StepRecipe },
    { title: "landing_step3_title", desc: "landing_step3_desc", time: "landing_step3_time", Visual: StepProfit },
  ] as const
  return (
    <section ref={ref} id="como-funciona" className="bg-canvas-alt border-y border-hairline scroll-mt-20">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 md:px-10 py-16 md:py-24 space-y-10">
        <SectionHeading kicker={t("landing_start_kicker")} title={t("landing_steps_title")} subtitle={t("landing_how_subtitle")} />
        <ol className="grid gap-5 md:grid-cols-3">
          {steps.map((s, i) => (
            <li key={s.title} {...reveal(seen, i * 150)}>
              <div className="h-full rounded-2xl border border-hairline bg-card p-5 space-y-4">
                <s.Visual on={seen} />
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-primary text-primary-foreground text-sm font-semibold">
                    {i + 1}
                  </span>
                  <span className="rounded-md bg-secondary px-2.5 py-0.5 text-xs text-muted-foreground">{t(s.time)}</span>
                </div>
                <p className="text-lg font-semibold text-foreground">{t(s.title)}</p>
                <p className="text-sm text-text-3 leading-relaxed">{t(s.desc)}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-2xl border border-hairline bg-card p-5">
          <p className="text-sm text-text-3 max-w-2xl">{t("landing_start_reveal")}</p>
          <Link href="/signup" className="shrink-0">
            <Button>
              {t("landing_start_cta")} <ArrowRight className="ml-1.5 h-4 w-4" />
            </Button>
          </Link>
        </div>
      </div>
    </section>
  )
}

// ─── Sin riesgo + nota del fundador ─────────────────────────────────────────

/**
 * Comparación por formas de trabajar (docs/240): sin marcas ni logos ajenos, sin cruces rojas y
 * reconociendo lo bueno de las hojas de cálculo. La publicidad comparativa (art. 21 de la
 * Markedsføringsloven, directiva 2006/114/CE) también alcanza a las referencias indirectas, y
 * «según la herramienta» evita afirmar qué tiene o no tiene un competidor.
 */
const COMPARE_ROWS = ["ingredients", "costing", "subrecipes", "updates", "import", "menus", "purchasing", "sales"] as const

export function LandingCompare() {
  const { t } = useLanguage()
  const [ref, seen] = useInViewOnce<HTMLElement>(0.15)
  const k = (row: string, col: string) => t(`landing_compare_${row}_${col}` as TranslationKey)
  const r = reveal(seen, 0)
  return (
    <section ref={ref} className="max-w-[1200px] mx-auto px-4 sm:px-6 md:px-10 py-16 md:py-24 space-y-10">
      <SectionHeading kicker={t("landing_compare_kicker")} title={t("landing_compare_title")} subtitle={t("landing_compare_subtitle")} />
      <div className={r.className} style={r.style}>
        {/* Pantallas anchas: tabla. */}
        <div className="hidden md:block overflow-hidden rounded-2xl border border-hairline bg-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-hairline text-left">
                <th className="p-4 font-medium text-text-3" scope="col">
                  {t("landing_compare_col_area")}
                </th>
                <th className="p-4 font-medium text-text-3" scope="col">{t("landing_compare_col_sheets")}</th>
                <th className="p-4 font-semibold text-foreground bg-primary-soft" scope="col">GastroMetrics</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {COMPARE_ROWS.map((row) => (
                <tr key={row}>
                  <th className="p-4 text-left font-medium text-foreground" scope="row">{k(row, "label")}</th>
                  <td className="p-4 text-text-3">{k(row, "sheets")}</td>
                  <td className="p-4 font-medium text-foreground bg-primary-soft">
                    <span className="inline-flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                      {k(row, "gm")}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {/* Celular: la misma tabla, con el tema como fila propia para que quepa. */}
        <div className="md:hidden overflow-hidden rounded-2xl border border-hairline bg-card">
          <table className="w-full table-fixed text-sm">
            <thead>
              <tr className="border-b border-hairline text-left">
                <th className="p-3 font-medium text-text-3" scope="col">{t("landing_compare_col_sheets")}</th>
                <th className="p-3 font-semibold text-foreground bg-primary-soft" scope="col">GastroMetrics</th>
              </tr>
            </thead>
            {COMPARE_ROWS.map((row) => (
              <tbody key={row} className="border-b border-hairline last:border-b-0">
                <tr>
                  <th className="px-3 pt-3 pb-1 text-left font-semibold text-foreground" colSpan={2} scope="colgroup">{k(row, "label")}</th>
                </tr>
                <tr>
                  <td className="px-3 pb-3 align-top text-text-3">{k(row, "sheets")}</td>
                  <td className="px-3 pb-3 align-top font-medium text-foreground bg-primary-soft">{k(row, "gm")}</td>
                </tr>
              </tbody>
            ))}
          </table>
        </div>
      </div>
      <div className="space-y-2 text-center">
        <p className="text-sm font-medium text-foreground">{t("landing_compare_flow")}</p>
        <p className="mx-auto max-w-2xl text-xs text-text-4">{t("landing_compare_note")}</p>
      </div>
    </section>
  )
}

export function LandingRiskAndFounder() {
  const { t } = useLanguage()
  const [ref, seen] = useInViewOnce<HTMLElement>(0.2)
  const risks = [
    { icon: Gift, title: "landing_risk1_title", desc: "landing_risk1_desc" },
    { icon: CreditCard, title: "landing_risk2_title", desc: "landing_risk2_desc" },
    { icon: ShieldCheck, title: "landing_risk3_title", desc: "landing_risk3_desc" },
    { icon: LifeBuoy, title: "landing_risk4_title", desc: "landing_risk4_desc" },
  ] as const
  return (
    <section ref={ref} className="bg-canvas-alt border-y border-hairline">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 md:px-10 py-16 md:py-24 grid gap-10 lg:grid-cols-[1.25fr_1fr] items-start">
        <div className="space-y-8">
          <SectionHeading title={t("landing_risk_title")} subtitle={t("landing_risk_subtitle")} />
          <div className="grid gap-4 sm:grid-cols-2">
            {risks.map((r, i) => (
              <div key={r.title} {...reveal(seen, i * 100)}>
                <div className="h-full rounded-2xl border border-hairline bg-card p-5 space-y-2">
                  <r.icon className="h-5 w-5 text-primary" />
                  <p className="text-base font-semibold text-foreground">{t(r.title)}</p>
                  <p className="text-sm text-text-3 leading-relaxed">{t(r.desc)}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
        <figure {...reveal(seen, 250)}>
          <div className="rounded-2xl border border-hairline bg-card p-6 md:p-8 space-y-5 lg:mt-24">
            <ChefHat className="h-7 w-7 text-primary" />
            <blockquote className="text-lg md:text-xl text-foreground leading-relaxed tracking-[-0.01em]">“{t("landing_founder_quote")}”</blockquote>
            <figcaption>
              <p className="text-sm font-semibold text-foreground">{t("landing_founder_name")}</p>
              <p className="text-xs text-text-4">{t("landing_founder_role")}</p>
            </figcaption>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              <Link href="/contacto" className="text-sm text-primary font-medium hover:underline inline-flex items-center gap-1">
                {t("landing_founder_contact")} <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <a
                href={TRUSTPILOT_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm text-primary font-medium hover:underline inline-flex items-center gap-1"
              >
                {t("landing_trust_link")} <ArrowRight className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </figure>
      </div>
    </section>
  )
}

// ─── Cierre ─────────────────────────────────────────────────────────────────

export function LandingClosing() {
  const { t } = useLanguage()
  return (
    <section className="px-4 sm:px-6 md:px-10 py-16 md:py-24">
      <div className="relative max-w-[1200px] mx-auto overflow-hidden rounded-3xl bg-foreground px-6 py-14 md:px-16 md:py-20 text-center">
        <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(50%_80%_at_50%_0%,hsl(var(--primary)/0.35),transparent_70%)]" />
        <div className="relative space-y-6">
          <h2 className="text-3xl md:text-[46px] font-semibold tracking-[-0.04em] text-background max-w-2xl mx-auto leading-[1.08] text-balance">
            {t("landing_closing_title")}
          </h2>
          <p className="text-background/70 max-w-xl mx-auto">{t("landing_closing_desc")}</p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link href="/signup">
              <Button size="lg" className="text-base px-7 py-3">
                {t("landing_closing_cta")} <ArrowRight className="ml-1.5 h-4 w-4" />
              </Button>
            </Link>
            <Link href="#por-dentro" className="text-sm text-background/80 hover:text-background inline-flex items-center gap-1">
              {t("landing_closing_secondary")} <ArrowDown className="h-3.5 w-3.5 rotate-180" />
            </Link>
          </div>
          <p className="text-sm text-background/60">{t("landing_closing_sub")}</p>
        </div>
      </div>
    </section>
  )
}
