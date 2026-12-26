"use client"

/**
 * Página de detalle de cada módulo (/caracteristicas/[slug]), rediseñada en docs/196 con las
 * piezas de la landing (components/marketing-ui.tsx): portada, la pantalla REAL del módulo en
 * el idioma de la página (no capturas viejas en español), cómo funciona paso a paso junto a la
 * captura, resumen, artículo relacionado, los demás módulos y el cierre.
 */

import Link from "next/link"
import { featurePages, type FeaturePageDef, type FeatureScreenshotDef } from "@/lib/feature-pages"
import { resourceArticles } from "@/lib/resource-articles"
import { SCANNER_RELEASE_READY } from "@/lib/scanner-publication"
import { scannerReleaseCopy } from "@/lib/i18n/scanner-release-copy"
import { publicCaptureCopy, type PublicCaptureKind } from "@/lib/i18n/public-capture-copy"
import { VerifiedPublicCapture } from "./verified-public-capture"
import { useLanguage } from "@/contexts/language-context"
import { ChefHat, Calculator, Package, UtensilsCrossed, ShoppingCart, BarChart3, ArrowRight, CheckCircle2, ListChecks } from "lucide-react"
import { GmFinance, GmImport, GmPos, GmShifts } from "@/components/icons/gm-icons"
import { PUBLIC_KICKER, CtaBand, MarketingPage, PAGE_WIDTH, PageHero, RealPdf, RealScreen, Reveal, SectionHeading } from "@/components/marketing-ui"

const icons: Record<string, React.ComponentType<{ className?: string }>> = {
  "fichas-tecnicas": ChefHat,
  costeo: Calculator,
  "ingredientes-inventario": Package,
  menus: UtensilsCrossed,
  mep: ListChecks,
  "ordenes-compra": ShoppingCart,
  estadisticas: BarChart3,
  // docs/330
  "ventas-pos": GmPos,
  finanzas: GmFinance,
  personal: GmShifts,
  importacion: GmImport,
}

function Shot({ shot }: { shot: FeatureScreenshotDef }) {
  const { t } = useLanguage()
  return (
    <figure className="space-y-3">
      {shot.screen === "pdf" ? (
        <div className="mx-auto max-w-md py-4">
          <RealPdf alt={t(shot.altKey)} />
        </div>
      ) : (
        <RealScreen screen={shot.screen} alt={t(shot.altKey)} url={`gastrometrics.org${shot.route}`} focus={shot.focus} />
      )}
      <figcaption className="text-sm text-text-3 text-center text-pretty">{t(shot.captionKey)}</figcaption>
    </figure>
  )
}

/** Additional evidence for the relevant workflow, below the normal module steps.
 * These are examples rather than claims that scanning is mandatory or automatic. */
function CurrentWorkflowCapture({ slug }: { slug: string }) {
  const { language } = useLanguage()
  const scanner = scannerReleaseCopy(language)
  const guide = publicCaptureCopy(language)
  const config = ({ "ingredientes-inventario": { kind: "inventory", context: "inventario" }, "ordenes-compra": { kind: "receiving", context: "compras" }, "ventas-pos": { kind: "pos", context: "salon" } } as const)[slug as "ingredientes-inventario" | "ordenes-compra" | "ventas-pos"]
  const showGuide = slug === "ingredientes-inventario"
  if ((!config || !SCANNER_RELEASE_READY) && !showGuide) return null
  return (
    <section className={`${PAGE_WIDTH} py-12 md:py-16 space-y-8`}>
      {config && SCANNER_RELEASE_READY && (
        <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr] lg:items-center rounded-xl border border-hairline bg-card p-4 sm:p-6">
          <div className="space-y-3 min-w-0">
            <h2 className="text-xl font-semibold text-foreground">{scanner.contexts[config.context].title}</h2>
            <p className="text-sm text-text-3">{scanner.contexts[config.context].description}</p>
            <p className="text-xs text-text-3">{scanner.planNote}</p>
            <p className="text-xs text-text-3">{scanner.landingNote}</p>
          </div>
          <VerifiedPublicCapture kind={config.kind satisfies PublicCaptureKind} />
        </div>
      )}
      {showGuide && (
        <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr] lg:items-center rounded-xl border border-hairline bg-card p-4 sm:p-6">
          <div className="space-y-3 min-w-0">
            <h2 className="text-xl font-semibold text-foreground">{guide.guideTitle}</h2>
            <p className="text-sm text-text-3">{guide.guideDescription}</p>
          </div>
          <VerifiedPublicCapture kind="guide" />
        </div>
      )}
    </section>
  )
}

export function CaracteristicasDetailContent({ feature }: { feature: FeaturePageDef }) {
  const { t } = useLanguage()

  const relatedArticle = resourceArticles.find((a) => a.relatedFeatureSlug === feature.slug)
  const [mainShot, ...moreShots] = feature.screenshots
  const others = featurePages.filter((f) => f.slug !== feature.slug)

  return (
    <MarketingPage>
      <PageHero kicker={t(feature.taglineKey)} title={t(feature.titleKey)} subtitle={t(feature.introKey)} back={{ href: "/about", label: t("feat_back_to_about") }} />

      {mainShot && (
        <div className={`${PAGE_WIDTH} pb-16 md:pb-20`}>
          <Reveal className="max-w-5xl mx-auto">
            <Shot shot={mainShot} />
          </Reveal>
        </div>
      )}

      <section className="bg-canvas-alt border-y border-hairline">
        <div className={`${PAGE_WIDTH} py-16 md:py-24 grid gap-12 lg:grid-cols-[1fr_1.15fr] lg:items-start`}>
          <div className="space-y-10">
            <SectionHeading kicker={t(feature.titleKey)} title={t("feat_how_it_works")} />
            <ol className="space-y-7">
              {feature.steps.map((step, index) => (
                <Reveal as="li" key={step.titleKey} delay={index * 90} className="flex gap-4">
                  <span className="w-9 h-9 rounded-full bg-primary text-primary-foreground flex items-center justify-center shrink-0 font-semibold text-sm tabular-nums">{index + 1}</span>
                  <div className="space-y-1">
                    <h3 className="font-semibold text-foreground">{t(step.titleKey)}</h3>
                    <p className="text-text-3 leading-relaxed text-pretty">{t(step.descKey)}</p>
                  </div>
                </Reveal>
              ))}
            </ol>
          </div>
          <div className="space-y-10 lg:sticky lg:top-24">
            {moreShots.length > 0 ? (
              moreShots.map((shot) => (
                <Reveal key={shot.screen}>
                  <Shot shot={shot} />
                </Reveal>
              ))
            ) : (
              <Reveal className="rounded-2xl border border-hairline bg-card p-6 md:p-8 space-y-4">
                <p className={`${PUBLIC_KICKER}`}>{t("feat_summary_title")}</p>
                <ul className="space-y-3">
                  {feature.highlightKeys.map((key) => (
                    <li key={key} className="flex items-start gap-3 text-foreground">
                      <CheckCircle2 className="h-5 w-5 text-primary shrink-0 mt-0.5" />
                      <span className="text-pretty">{t(key)}</span>
                    </li>
                  ))}
                </ul>
              </Reveal>
            )}
          </div>
        </div>
      </section>

      <CurrentWorkflowCapture slug={feature.slug} />

      {moreShots.length > 0 && (
        <section className={`${PAGE_WIDTH} py-16 md:py-20 space-y-8`}>
          <SectionHeading title={t("feat_summary_title")} />
          <ul className="grid gap-4 sm:grid-cols-2">
            {feature.highlightKeys.map((key, i) => (
              <Reveal as="li" key={key} delay={i * 70} className="flex items-start gap-3 rounded-2xl border border-hairline bg-card p-5 text-foreground">
                <CheckCircle2 className="h-5 w-5 text-primary shrink-0 mt-0.5" />
                <span className="text-pretty">{t(key)}</span>
              </Reveal>
            ))}
          </ul>
        </section>
      )}

      <section className={`${PAGE_WIDTH} ${moreShots.length > 0 ? "pb-4" : "py-16 md:py-20"} space-y-10`}>
        {relatedArticle && (
          <Reveal>
            <Link
              href={`/recursos/${relatedArticle.slug}`}
              className="group flex flex-col sm:flex-row sm:items-center gap-4 justify-between rounded-2xl border border-hairline bg-card p-5 md:p-6 hover:border-primary/40 transition-colors"
            >
              <span className="text-sm text-foreground">
                {t("resource_related_article_prefix")} <span className="font-semibold">{t(relatedArticle.titleKey)}</span>
              </span>
              <span className="text-sm font-medium text-primary inline-flex items-center gap-1 shrink-0">
                {t("resource_read_article")} <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>
          </Reveal>
        )}

        <div className="space-y-5">
          <p className="text-xs font-semibold text-text-4">{t("feat_other_modules")}</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {others.map((f, i) => {
              const OtherIcon = icons[f.slug] ?? ChefHat
              return (
                <Reveal key={f.slug} delay={i * 60}>
                  <Link href={`/caracteristicas/${f.slug}`} className="group flex h-full items-center gap-3 rounded-xl border border-hairline bg-card p-4 hover:border-primary/40 transition-colors">
                    <OtherIcon className="h-5 w-5 text-primary shrink-0" />
                    <span className="text-sm font-medium text-foreground group-hover:text-primary">{t(f.titleKey)}</span>
                  </Link>
                </Reveal>
              )
            })}
          </div>
        </div>
      </section>

      <CtaBand
        title={t("feat_ready_title")}
        desc={t("landing_closing_desc")}
        primary={{ href: "/signup", label: t("about_cta_button1") }}
        secondary={{ href: "/about", label: t("feat_view_all_modules") }}
        note={t("landing_closing_sub")}
      />
    </MarketingPage>
  )
}
