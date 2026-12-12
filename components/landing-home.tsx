"use client"

/**
 * Secciones de la portada nueva (docs/402, brief del dueño): demo de un cambio, importar, el
 * ecosistema con el plan de cada bloque, tipos de cocina, resumen de planes y cierre. Cada una
 * dice una sola cosa; lo que antes se repetía (tres demos, dos calculadoras) se fue a otras páginas.
 */

import { useId, useState } from "react"
import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { CtaBand, PAGE_WIDTH, PUBLIC_H2, PUBLIC_KICKER, RealScreen, Reveal, SectionHeading } from "@/components/marketing-ui"
import { useLanguage } from "@/contexts/language-context"
import type { TranslationKey } from "@/lib/i18n/translations"
import { BUTTER_DEMO, butterDemo, butterWeeklyImpact, type ButterRecipeKey } from "@/lib/landing-butter-demo"
import { getLocalizedPlans } from "@/lib/plans"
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
              onChange={(e) => setButter(Number(e.target.value))}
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
                  <dt className="text-text-3">{t("hp_demo_price")}</dt>
                  {/* El precio sube al sugerido cuando el costo lo deja corto (docs/162, docs/410). */}
                  <dd className="text-right font-medium tabular-nums text-foreground">
                    {r.short && <s className="mr-1.5 font-normal text-text-3">{money(r.basePrice)}</s>}
                    {money(r.price)}
                  </dd>
                  <dt className="text-text-3">{t("hp_demo_foodcost")}</dt>
                  <dd className="text-right font-medium tabular-nums text-foreground">{r.foodCostPercent.toFixed(1)} %</dd>
                  <dt className="text-text-3">{t("hp_demo_margin")}</dt>
                  <dd className="text-right font-medium tabular-nums text-foreground">{money(r.margin)}</dd>
                </dl>
                <p className={"text-xs " + (r.short ? "text-warning font-medium" : "text-text-3")}>
                  {r.short ? t("hp_demo_raise").replace("{old}", money(r.basePrice)).replace("{price}", money(r.price)) : t("hp_demo_ok")}
                </p>
              </li>
            ))}
          </ul>
          {/* docs/418 (pedido del dueño): lo que se va del margen por semana y por mes si el precio no cambia. */}
          <ButterImpact weekly={impact.weekly} monthly={impact.monthly} />
          <p className="text-center text-xs text-text-3">{t("hp_demo_note")}</p>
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
      <p className="text-sm font-medium text-foreground">{gain ? t("hp_demo_gain_title") : t("hp_demo_loss_title")}</p>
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
      <p className="text-xs text-text-3">{weekly === 0 ? t("hp_demo_loss_hint") : t("hp_demo_loss_note")}</p>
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
          <p className="text-sm text-text-3">{t("landing_import_note")}</p>
        </Reveal>
        <RealScreen screen="importar" alt={t("hp_import_screen_alt")} url="gastrometrics.org/ingredientes" />
      </div>
    </section>
  )
}

const ECO_NODES = [
  { n: 1, href: "/caracteristicas/ingredientes-inventario" },
  { n: 2, href: "/caracteristicas/fichas-tecnicas" },
  { n: 3, href: "/caracteristicas/ordenes-compra" },
  { n: 4, href: "/caracteristicas/ventas-pos" },
  { n: 5, href: "/caracteristicas/finanzas" },
] as const

/** 4 · «De una receta a toda tu operación.» — cada bloque con su plan (docs/330, docs/257). */
export function LandingEcosystemFlow() {
  const { t } = useLanguage()
  const key = (n: number, part: "title" | "desc" | "plan") => `eco_node${n}_${part}` as TranslationKey
  return (
    <section id="ecosistema" className="scroll-mt-24 bg-canvas-alt border-y border-hairline">
      <div className={`${PAGE_WIDTH} py-16 md:py-24 space-y-10`}>
        <SectionHeading title={t("hp_eco_title")} subtitle={t("eco_subtitle")} center />
        <ol className="grid gap-3 lg:grid-cols-5">
          {ECO_NODES.map(({ n, href }) => (
            <li key={n}>
              <Link
                href={href}
                className="group flex h-full flex-col gap-2 rounded-xl border border-hairline bg-card p-4 hover:border-foreground/30 transition-colors"
              >
                <span className="text-sm font-medium text-text-3 tabular-nums">{n}</span>
                <span className="font-semibold text-foreground">{t(key(n, "title"))}</span>
                <span className="text-sm text-text-3 flex-1">{t(key(n, "desc"))}</span>
                <span className="text-xs font-medium text-foreground">{t(key(n, "plan"))}</span>
                <span className="inline-flex items-center gap-1 text-sm text-text-3 group-hover:text-foreground">
                  {t("eco_node_more")} <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

const USES = ["pastry", "restaurant", "catering", "bar", "truck"] as const

/** 5 · «Una herramienta. Diferentes cocinas.» */
export function LandingUses() {
  const { t } = useLanguage()
  return (
    <section>
      <div className={`${PAGE_WIDTH} py-16 md:py-24 space-y-10`}>
        <SectionHeading title={t("hp_uses_title")} center />
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {USES.map((u) => (
            <li key={u}>
              <Link href={`/para/${industrySlugByKey[u]}`} className="group flex h-full flex-col gap-2 rounded-xl border border-hairline bg-card p-4 hover:border-primary/40 transition-colors">
                <span className="font-semibold text-foreground group-hover:text-primary">{t(`hp_use_${u}` as TranslationKey)}</span>
                <span className="text-sm text-text-3 flex-1">{t(`hp_use_${u}_desc` as TranslationKey)}</span>
                <ArrowRight className="h-4 w-4 text-primary" aria-hidden="true" />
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
                {t("landing_plan_ideal_label")} {t(`landing_plan_ideal_${plan.slug.replace(/-/g, "_")}` as TranslationKey)}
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
