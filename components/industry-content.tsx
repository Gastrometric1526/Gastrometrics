"use client"

/**
 * Página por tipo de negocio (/para/<slug>, docs/403): portada, la pantalla real que más le
 * sirve, 3 puntos con la página de su función, los demás tipos de negocio y el cierre.
 * Datos en lib/industry-pages.ts; textos ind_* en los 6 idiomas.
 */

import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import type { TranslationKey } from "@/lib/i18n/translations"
import { industryPages, type IndustryPage } from "@/lib/industry-pages"
import { CtaBand, MarketingPage, PAGE_WIDTH, PageHero, RealScreen, Reveal, SectionHeading } from "@/components/marketing-ui"

export function IndustryContent({ page }: { page: IndustryPage }) {
  const { t } = useLanguage()
  const k = (suffix: string) => t(`ind_${page.key}_${suffix}` as TranslationKey)
  const others = industryPages.filter((p) => p.slug !== page.slug)

  return (
    <MarketingPage>
      <PageHero title={k("title")} subtitle={k("sub")} />

      <div className={`${PAGE_WIDTH} pb-16 md:pb-20`}>
        <Reveal className="max-w-5xl mx-auto">
          <RealScreen screen={page.screen} alt={k("title")} url={page.screenUrl} priority />
        </Reveal>
      </div>

      <section className="bg-canvas-alt border-y border-hairline">
        <div className={`${PAGE_WIDTH} py-16 md:py-24 space-y-10`}>
          <SectionHeading title={t("ind_points_title")} center />
          <ul className="grid gap-4 md:grid-cols-3">
            {page.points.map((href, i) => (
              <Reveal as="li" key={href + i} delay={i * 80} className="flex flex-col gap-3 rounded-2xl border border-hairline bg-card p-6">
                <h3 className="font-semibold text-foreground text-lg text-balance">{k(`p${i + 1}_t`)}</h3>
                <p className="text-text-3 leading-relaxed text-pretty flex-1">{k(`p${i + 1}_d`)}</p>
                <Link href={href} className="text-sm font-medium text-primary inline-flex items-center gap-1 hover:underline">
                  {t("ind_see_feature")} <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Reveal>
            ))}
          </ul>
        </div>
      </section>

      <section className={`${PAGE_WIDTH} py-16 md:py-20 space-y-5`}>
        <p className="text-xs font-semibold text-text-4">{t("ind_other")}</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {others.map((p) => (
            <Link
              key={p.slug}
              href={`/para/${p.slug}`}
              className="group flex h-full items-center justify-between gap-3 rounded-xl border border-hairline bg-card p-4 hover:border-primary/40 transition-colors"
            >
              <span className="text-sm font-medium text-foreground group-hover:text-primary">{t(`hp_use_${p.key}` as TranslationKey)}</span>
              <ArrowRight className="h-4 w-4 text-text-3 shrink-0" />
            </Link>
          ))}
        </div>
      </section>

      <CtaBand
        title={t("ind_cta_title")}
        desc={t("landing_closing_desc")}
        primary={{ href: "/signup", label: t("hp_hero_cta") }}
        note={t("hp_closing_sub")}
      />
    </MarketingPage>
  )
}
