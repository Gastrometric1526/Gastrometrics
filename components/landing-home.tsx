"use client"

/**
 * Secciones de la portada nueva (docs/402, brief del dueño): demo de un cambio, importar, el
 * ecosistema con el plan de cada bloque, tipos de cocina, resumen de planes y cierre. Cada una
 * dice una sola cosa; lo que antes se repetía (tres demos, dos calculadoras) se fue a otras páginas.
 */

import { useId, useState } from "react"
import Link from "next/link"
import { ArrowDown, ArrowRight, Calculator, CalendarDays, ClipboardCheck, ShoppingBasket, ChartNoAxesCombined } from "lucide-react"
import { CtaBand, PAGE_WIDTH, PUBLIC_H2, PUBLIC_KICKER, RealScreen, Reveal, SectionHeading } from "@/components/marketing-ui"
import { useLanguage } from "@/contexts/language-context"
import type { TranslationKey } from "@/lib/i18n/translations"
import { BUTTER_DEMO, butterDemo, butterWeeklyImpact, type ButterRecipeKey } from "@/lib/landing-butter-demo"
import { SCANNER_RELEASE_READY } from "@/lib/scanner-publication"
import { VerifiedPublicCapture } from "./verified-public-capture"
import { scannerReleaseCopy, scannerPlanCopy } from "@/lib/i18n/scanner-release-copy"
import { getLocalizedPlans } from "@/lib/plans"
import { useUsedOnce } from "@/components/tools/tool-fields"
import { ToolList } from "@/components/tools/tool-list"
import { Button } from "@/components/ui/button"
import { industrySlugByKey } from "@/lib/industry-pages"

const money = (n: number) => `$${n.toFixed(2)}`

const RECIPE_NAME: Record<ButterRecipeKey, TranslationKey> = {
  brownie: "hp_demo_brownie",
  cookies: "hp_demo_cookies",
  croissant: "hp_demo_croissant",
}

/** 2 · «Un cambio. Todas tus recetas actualizadas.» */
export function LandingButterDemo() {
  const { t } = useLanguage()
  const id = useId()
  const [butter, setButter] = useState<number>(BUTTER_DEMO.initial)
  const rows = butterDemo(butter)
  const impact = butterWeeklyImpact(butter)
  const used = useUsedOnce("demo_used")

  return (
    <section id="demo" className="scroll-mt-24 bg-canvas-alt border-y border-hairline">
      <div className={`${PAGE_WIDTH} py-16 md:py-24 space-y-10`}>
        <SectionHeading kicker={t("hp_demo_kicker")} title={t("hp_demo_title")} subtitle={t("hp_demo_sub")} center />

        <div className="max-w-3xl mx-auto space-y-6">
          <div className="rounded-xl border border-hairline bg-card p-4 sm:p-6 space-y-3">
            <div className="flex items-baseline justify-between gap-4">
              <label htmlFor={id} className="text-sm font-medium text-foreground">
                {t("hp_demo_butter")}
              </label>
              <output htmlFor={id} className="text-2xl font-semibold tabular-nums text-foreground">
                {money(butter)}
              </output>
            </div>
            <input
              id={id}
              type="range"
              min={BUTTER_DEMO.min}
              max={BUTTER_DEMO.max}
              step={BUTTER_DEMO.step}
              value={butter}
              onChange={(e) => {
                setButter(Number(e.target.value))
                used()
              }}
              className="w-full h-11 cursor-pointer accent-[hsl(var(--primary))]"
            />
            <div className="flex justify-between text-xs text-text-3 tabular-nums">
              <span>{money(BUTTER_DEMO.min)}</span>
              <span>{money(BUTTER_DEMO.max)}</span>
            </div>
          </div>

          <ul className="grid gap-4 sm:grid-cols-3" aria-live="polite">
            {rows.map((r) => (
              <li key={r.key} className="rounded-xl border border-hairline bg-card p-4 space-y-3">
                <div>
                  <p className="font-semibold text-foreground">{t(RECIPE_NAME[r.key])}</p>
                  <p className="text-xs text-text-3">{t("hp_demo_butter_qty").replace("{g}", String(r.butterGrams))}</p>
                </div>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                  <dt className="text-text-3">{t("hp_demo_cost")}</dt>
                  <dd className="text-right font-medium tabular-nums text-foreground">{money(r.cost)}</dd>
                  <dt className="text-text-3">{t("hp_demo_current")}</dt>
                  <dd className="text-right font-medium tabular-nums text-foreground">{money(r.basePrice)}</dd>
                  {/* El sugerido sube cuando el costo deja corto el precio actual (docs/162, docs/410). */}
                  <dt className="text-text-3">{t("hp_demo_suggested")}</dt>
                  <dd className={"text-right font-semibold tabular-nums " + (r.short ? "text-warning" : "text-foreground")}>{money(r.price)}</dd>
                  <dt className="text-text-3">{t("hp_demo_foodcost")}</dt>
                  <dd className="text-right font-medium tabular-nums text-foreground">{r.foodCostPercent.toFixed(1)} %</dd>
                  <dt className="text-text-3">{t("hp_demo_margin")}</dt>
                  <dd className="text-right font-medium tabular-nums text-foreground">{money(r.margin)}</dd>
                </dl>
                <p className={"text-xs " + (r.short ? "text-warning font-medium" : "text-text-3")}>
                  {r.short ? t("hp_demo_short").replace("{price}", money(r.price)) : t("hp_demo_ok")}
                </p>
              </li>
            ))}
          </ul>
          {/* docs/418 (pedido del dueño): lo que se va del margen por semana y por mes si el precio no cambia. */}
          <ButterImpact weekly={impact.weekly} monthly={impact.monthly} />
          <p className="text-center text-xs text-text-3">{t("hp_demo_note")}</p>
          <div className="text-center">
            <Button asChild size="lg" className="h-auto min-h-12 whitespace-normal px-7 py-2 text-base">
              <Link href="/signup">
                {t("hp_demo_cta")} <ArrowRight className="ml-1.5 h-4 w-4 shrink-0" />
              </Link>
            </Button>
          </div>
        </div>
      </div>
    </section>
  )
}

function ButterImpact({ weekly, monthly }: { weekly: number; monthly: number }) {
  const { t } = useLanguage()
  const gain = weekly < 0
  const sign = weekly === 0 ? "" : gain ? "+" : "−"
  const fmt = (n: number) => `${sign}${money(Math.abs(n))}`
  const tone = weekly === 0 ? "text-foreground" : gain ? "text-success" : "text-destructive"
  return (
    <div className="rounded-xl border border-hairline bg-card p-4 sm:p-6 space-y-4" aria-live="polite">
      <p className="text-sm font-medium text-foreground">{gain ? t("hp_demo_gain_title") : t("hp_demo_margin_title")}</p>
      <div className="grid grid-cols-2 gap-3">
        {[
          { label: t("hp_demo_loss_week"), value: weekly },
          { label: t("hp_demo_loss_month"), value: monthly },
        ].map((b) => (
          <div key={b.label} className="rounded-lg bg-canvas-alt p-3 sm:p-4">
            <p className="text-xs text-text-3">{b.label}</p>
            <p className={`whitespace-nowrap text-xl sm:text-3xl font-semibold tabular-nums tracking-[-0.03em] ${tone}`}>{fmt(b.value)}</p>
          </div>
        ))}
      </div>
      <p className="text-xs text-text-3">{weekly === 0 ? t("hp_demo_loss_hint") : t("hp_demo_margin_note")}</p>
    </div>
  )
}

/** 3 · «No necesitas comenzar desde cero.» — antes del ecosistema (docs/256). */
export function LandingImport() {
  const { t } = useLanguage()
  const formats = ["Excel", "CSV", "PDF", t("hp_import_photo"), t("hp_import_text"), t("hp_import_receipt")]
  return (
    <section id="importar" className="scroll-mt-24">
      <div className={`${PAGE_WIDTH} py-16 md:py-24 grid gap-10 lg:grid-cols-2 lg:items-center`}>
        <Reveal className="space-y-5">
          <p className={PUBLIC_KICKER}>{t("landing_import_kicker")}</p>
          <h2 className={`${PUBLIC_H2} text-foreground`}>{t("hp_import_title")}</h2>
          <p className="text-lg text-text-3 text-pretty">{t("hp_import_sub")}</p>
          <ul className="flex flex-wrap gap-2">
            {formats.map((f) => (
              <li key={f} className="rounded-md border border-hairline bg-card px-3 py-1.5 text-sm text-foreground">
                {f}
              </li>
            ))}
          </ul>
          <p className="text-foreground font-medium">{t("hp_import_time")}</p>
        </Reveal>
        <RealScreen screen="importar" alt={t("hp_import_screen_alt")} url="gastrometrics.org/ingredientes" />
      </div>
    </section>
  )
}

const ECO_NODES = [
  { n: 1, icon: Calculator, href: "/caracteristicas/fichas-tecnicas", plan: "eco_node1_plan" },
  { n: 2, icon: CalendarDays, href: "/caracteristicas/menus", plan: "hp_workflow_plan2" },
  { n: 3, icon: ClipboardCheck, href: "/caracteristicas/mep", plan: "hp_workflow_plan3" },
  { n: 4, icon: ShoppingBasket, href: "/caracteristicas/ventas-pos", plan: "eco_node4_plan" },
  { n: 5, icon: ChartNoAxesCombined, href: "/caracteristicas/estadisticas", plan: "eco_node5_plan" },
] as const

const RELEASE_TOOLS = [
  { href: "/caracteristicas/ingredientes-inventario", title: "public_release_usage_title", desc: "public_release_usage_desc", plan: "eco_node1_plan" },
  { href: "/caracteristicas/menus", title: "public_release_service_title", desc: "public_release_service_desc", plan: "public_release_service_plan" },
  { href: "/caracteristicas/ingredientes-inventario", title: "public_release_count_title", desc: "public_release_count_desc", plan: "public_release_count_plan" },
  { href: "/caracteristicas/estadisticas", title: "public_release_reports_title", desc: "public_release_reports_desc", plan: "eco_node5_plan" },
] as const

/** Compact proof of the connected workflow; no new module or speculative future feature. */
export function LandingWorkflowUpdates() {
  const { t } = useLanguage()
  return (
    <div className="space-y-4 rounded-2xl border border-hairline bg-card p-4 sm:p-6" data-testid="landing-release-tools">
      <div className="space-y-1">
        <h3 className="text-xl font-semibold text-foreground">{t("public_release_title")}</h3>
        <p className="text-sm text-text-3">{t("public_release_intro")}</p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {RELEASE_TOOLS.map((tool) => (
          <li key={tool.title} className="min-w-0">
            <Link href={tool.href} className="group flex h-full flex-col gap-1.5 rounded-lg border border-hairline p-3 hover:border-primary/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
              <span className="flex items-start justify-between gap-2 font-semibold text-foreground">
                <span className="min-w-0 break-words">{t(tool.title)}</span><ArrowRight className="mt-1 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              </span>
              <span className="flex-1 text-sm text-text-3 break-words">{t(tool.desc)}</span>
              <span className="text-xs font-medium text-text-3 break-words">{t(tool.plan)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** One compact contextual message, not a second scanner marketing module. */
export function LandingScannerRelease() {
  const {language}=useLanguage()
  if(!SCANNER_RELEASE_READY)return null
  const copy=scannerReleaseCopy(language)
  return <section className="rounded-xl border border-hairline bg-card p-4 sm:p-6 grid gap-5 md:grid-cols-[1fr_1.15fr] md:items-center" aria-labelledby="landing-scanner-title" data-testid="landing-scanner-release">
    <div className="space-y-3 min-w-0">
      <h3 id="landing-scanner-title" className="text-xl font-semibold text-foreground">{copy.landingTitle}</h3>
      <p className="text-sm text-text-3">{copy.landingIntro}</p>
      <p className="text-xs text-text-3">{copy.landingNote}</p>
    </div>
    <VerifiedPublicCapture kind="catalog" />
  </section>
}

/** Visual workflow: the data entered once becomes useful throughout the kitchen. */
export function LandingEcosystemFlow() {
  const { t } = useLanguage()
  return (
    <section id="ecosistema" aria-labelledby="workflow-title" className="scroll-mt-24 bg-canvas-alt border-y border-hairline">
      <div className={`${PAGE_WIDTH} py-16 md:py-24 space-y-8`}>
        <div className="max-w-3xl mx-auto space-y-3 text-center">
          <h2 id="workflow-title" className={PUBLIC_H2}>{t("hp_story_title")}</h2>
          <p className="text-lg text-text-3 text-pretty">{t("hp_story_sub")}</p>
        </div>
        <ol className="grid gap-3 lg:grid-cols-5" data-testid="landing-workflow">
          {ECO_NODES.map(({ n, icon: Icon, href, plan }) => (
            <li key={n} className="relative min-w-0">
              <Link
                href={href}
                className="group flex h-full flex-col gap-3 rounded-xl border border-hairline bg-card p-4 hover:border-primary/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary transition-colors"
              >
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span aria-hidden="true" className="text-xs font-semibold tabular-nums text-text-3">0{n}</span>
                </div>
                <span className="font-semibold text-foreground break-words">{t(`hp_workflow_title${n}` as TranslationKey)}</span>
                <span className="text-sm text-text-3 flex-1 break-words">{t(`hp_story_${n}` as TranslationKey)}</span>
                <span className="rounded-md bg-canvas-alt px-2 py-1 text-xs font-medium text-text-3 break-words">{t(plan)}</span>
                <span className="inline-flex items-center gap-1 text-sm text-primary group-hover:underline">
                  {t("eco_node_more")} <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </span>
              </Link>
              {n < ECO_NODES.length && (
                <span aria-hidden="true" className="absolute -bottom-3.5 left-1/2 z-10 -translate-x-1/2 rounded-full bg-canvas-alt p-0.5 text-primary lg:left-auto lg:right-[-10px] lg:bottom-auto lg:top-8 lg:translate-x-0">
                  <ArrowDown className="h-4 w-4 lg:hidden" />
                  <ArrowRight className="hidden h-4 w-4 lg:block" />
                </span>
              )}
            </li>
          ))}
        </ol>
        <LandingScannerRelease />
        <LandingWorkflowUpdates />
      </div>
    </section>
  )
}

const USES = ["home", "chef", "pastry", "restaurant", "catering", "bar", "truck", "student"] as const

/** 5 · «Una herramienta. Diferentes cocinas.» */
export function LandingUses() {
  const { t } = useLanguage()
  return (
    <section>
      <div className={`${PAGE_WIDTH} py-16 md:py-24 space-y-10`}>
        <SectionHeading title={t("hp_uses_title")} subtitle={t("hp_uses_sub")} center />
        <ul className="flex flex-wrap justify-center gap-3 sm:gap-4">
          {USES.map((u) => (
            <li key={u} className="w-[calc(50%-0.375rem)] sm:w-[calc(50%-0.5rem)] lg:w-[calc(25%-0.75rem)]">
              <Link href={`/para/${industrySlugByKey[u]}`} className="group flex h-full flex-col gap-2 rounded-xl border border-hairline bg-card p-4 hover:border-primary/40 transition-colors">
                <span className="font-semibold text-foreground group-hover:text-primary">{t(`hp_use_${u}` as TranslationKey)}</span>
                <ArrowRight className="mt-auto h-4 w-4 text-primary" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

/** 6 · «Empieza con lo que necesitas.» — una línea por plan, precios de lib/plans.ts. */
export function LandingPlansSummary() {
  const { t, language } = useLanguage()
  const plans = getLocalizedPlans(language)
  return (
    <section className="bg-canvas-alt border-y border-hairline">
      <div className={`${PAGE_WIDTH} py-16 md:py-24 space-y-8`}>
        <SectionHeading title={t("hp_plans_title")} subtitle={t("landing_plans_subtitle")} center />
        <ul className="max-w-3xl mx-auto divide-y divide-hairline rounded-xl border border-hairline bg-card">
          {plans.map((plan) => (
            <li key={plan.slug} className="flex flex-col gap-1 p-4 sm:flex-row sm:items-center sm:gap-6">
              <span className="font-semibold text-foreground sm:w-36 shrink-0">{plan.name}</span>
              <span className="text-sm text-text-3 flex-1">
                <span className="block text-base font-medium text-foreground">{t(`hp_outcome_${plan.slug.replace(/-/g, "_")}` as TranslationKey)}</span>
                {t("landing_plan_ideal_label")} {t(`landing_plan_ideal_${plan.slug.replace(/-/g, "_")}` as TranslationKey)}
                {SCANNER_RELEASE_READY&&<span className="block mt-1 text-xs">{scannerPlanCopy(language,plan.slug)}</span>}
              </span>
              <span className="font-semibold tabular-nums text-foreground sm:text-right sm:w-28 shrink-0">
                {plan.priceUsdCents === 0 ? (
                  t("hp_plans_free")
                ) : (
                  <>
                    ${(plan.priceUsdCents / 100).toFixed(0)}
                    <span className="text-sm font-normal text-text-3">{t("hp_plans_month")}</span>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
        <div className="text-center">
          <Link href="/planes" className="inline-flex items-center gap-1.5 font-medium text-foreground underline underline-offset-4 hover:text-primary min-h-11">
            {t("hp_plans_compare")} <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </section>
  )
}

/** Herramientas gratis, sin registro (docs/452). */
export function LandingTools() {
  const { t } = useLanguage()
  return (
    <section id="herramientas" className="scroll-mt-24 bg-canvas-alt border-y border-hairline">
      <div className={`${PAGE_WIDTH} py-16 md:py-24 space-y-10`}>
        <SectionHeading title={t("tools_title")} subtitle={t("tools_sub")} center />
        <ToolList compact />
      </div>
    </section>
  )
}

/** Quién la hizo, qué pasa con los datos y cómo verla en vivo (docs/452). Sin testimonios inventados. */
export function LandingTrust() {
  const { t } = useLanguage()
  const link = "inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary hover:underline"
  return (
    <section>
      <div className={`${PAGE_WIDTH} py-16 md:py-24 grid gap-4 lg:grid-cols-[1.4fr_1fr_1fr]`}>
        <figure className="flex flex-col gap-4 rounded-2xl border border-hairline bg-card p-6">
          <h2 className="text-xl font-semibold text-foreground">{t("hp_trust_chef_title")}</h2>
          <blockquote className="flex-1 leading-relaxed text-foreground">«{t("landing_founder_quote")}»</blockquote>
          <figcaption>
            <p className="text-sm font-semibold text-foreground">{t("landing_founder_name")}</p>
            <p className="text-xs text-text-3">{t("landing_founder_role")}</p>
          </figcaption>
        </figure>
        {(
          [
            { title: "hp_trust_data_title", desc: "hp_trust_data_desc", cta: "hp_trust_privacy", href: "/politica-privacidad" },
            { title: "hp_trust_demo_title", desc: "hp_trust_demo_desc", cta: "hp_trust_demo_cta", href: "/contacto" },
          ] as const
        ).map((c) => (
          <div key={c.title} className="flex flex-col gap-3 rounded-2xl border border-hairline bg-card p-6">
            <h2 className="text-xl font-semibold text-foreground">{t(c.title)}</h2>
            <p className="flex-1 text-text-3 leading-relaxed">{t(c.desc)}</p>
            <Link href={c.href} className={link}>
              {t(c.cta)} <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        ))}
      </div>
    </section>
  )
}

/** 7 · «Menos administración. Más cocina.» */
export function LandingHomeClosing() {
  const { t } = useLanguage()
  return (
    <CtaBand
      title={t("hp_closing_title")}
      desc={t("landing_closing_desc")}
      primary={{ href: "/signup", label: t("hp_hero_cta") }}
      note={t("hp_closing_sub")}
    />
  )
}
