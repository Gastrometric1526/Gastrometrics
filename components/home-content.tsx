"use client"

import Link from "next/link"
import { ArrowRight, Upload } from "lucide-react"
import { MarketingHeader } from "@/components/marketing-header"
import { MarketingFooter } from "@/components/marketing-footer"
import { InstallAppButton } from "@/components/install-app-button"
import { Button } from "@/components/ui/button"
import { PAGE_WIDTH, PUBLIC_H1, SectionHeading } from "@/components/marketing-ui"
import { useLanguage } from "@/contexts/language-context"
import { PublicReviews } from "@/components/public-reviews"
import { LandingHeroBackdrop } from "@/components/landing-hero-backdrop"
import { LandingHeroDemo } from "@/components/landing-hero-demo"
import { LandingProblem } from "@/components/landing-sections"
import {
  LandingButterDemo,
  LandingEcosystemFlow,
  LandingHomeClosing,
  LandingImport,
  LandingPlansSummary,
  LandingUses,
} from "@/components/landing-home"

// Portada (docs/418, pedido del dueño después de docs/409): «me gustaba más con ese montón de
// animaciones y un poquito de datos gastronómicos». Portada con la app en uso de fondo y el
// mensaje principal, importar (docs/256) → la Ficha armándose sola (docs/196) → datos de la
// industria con su fuente → la mantequilla con lo que se pierde por semana y por mes → importar
// en detalle → de una receta a toda la operación (docs/330) → tipos de cocina → planes →
// reseñas (desde 3) → cierre. «Pruébalo sin cuenta» salió (decisión del dueño, docs/418).
export function HomeContent() {
  const { t } = useLanguage()

  return (
    <div className="gm-landing-root min-h-screen bg-background">
      <MarketingHeader />

      <main>
        {/* Portada: la app en uso de fondo, difuminada, y el mensaje principal: importar (docs/256). */}
        <section className="relative overflow-hidden">
          <LandingHeroBackdrop />
          <div className="relative max-w-[1200px] mx-auto px-4 sm:px-6 md:px-10 pt-14 md:pt-24 pb-20 md:pb-32 min-h-[min(760px,calc(100svh-64px))] flex items-center">
            <div className="space-y-6 text-center max-w-3xl mx-auto">
              <Link href="#importar" className="inline-flex flex-wrap items-center justify-center gap-1.5 text-sm text-foreground">
                <Upload className="h-4 w-4 text-primary" aria-hidden="true" />
                <span className="font-medium">{t("hp_hero_formats_label")}</span>
                {["Excel", "CSV", "PDF", t("hp_fmt_photo"), t("hp_fmt_receipt"), t("hp_fmt_text")].map((f) => (
                  <span key={f} className="rounded-full border border-hairline bg-card px-2.5 py-0.5 text-xs font-medium">
                    {f}
                  </span>
                ))}
              </Link>
              <h1 className={PUBLIC_H1}>{t("hp_hero_title")}</h1>
              <p className="text-lg text-foreground/80 max-w-2xl mx-auto text-pretty">{t("hp_hero_desc")}</p>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                <Link href="/signup">
                  <Button size="lg" className="text-base px-7 h-12">
                    {t("hp_hero_cta_import")} <ArrowRight className="ml-1.5 h-4 w-4" />
                  </Button>
                </Link>
                <Link href="#ficha">
                  <Button size="lg" variant="outline" className="text-base px-7 h-12 bg-card">
                    {t("hp_hero_how")}
                  </Button>
                </Link>
              </div>
              <p className="text-sm text-foreground/75">{t("hp_hero_micro")}</p>
            </div>
          </div>
        </section>

        {/* Así queda tu receta: la Ficha Técnica armándose sola (vuelve de docs/196). */}
        <section id="ficha" className="scroll-mt-24">
          <div className={`${PAGE_WIDTH} py-16 md:py-24 space-y-10`}>
            <SectionHeading kicker={t("hp_sheet_kicker")} title={t("hp_sheet_title")} subtitle={t("hp_sheet_sub")} center />
            <LandingHeroDemo />
          </div>
        </section>

        {/* Datos de la industria, con su fuente y las cifras que suben al aparecer. */}
        <LandingProblem />

        {/* Un cambio, todas tus recetas, y cuánto se pierde por semana y por mes. */}
        <LandingButterDemo />

        {/* No necesitas comenzar desde cero. */}
        <LandingImport />

        {/* De una receta a toda tu operación. */}
        <LandingEcosystemFlow />

        {/* Una herramienta, diferentes cocinas. */}
        <LandingUses />

        {/* Empieza con lo que necesitas. */}
        <LandingPlansSummary />

        {/* Opiniones reales (docs/173): solo con 3 o más publicadas con permiso. */}
        <PublicReviews variant="landing" max={3} wrapperClassName="max-w-[1200px] mx-auto px-4 sm:px-6 md:px-10 py-16 md:py-20" />

        {/* 7 · Menos administración. Más cocina. */}
        <LandingHomeClosing />
      </main>

      <MarketingFooter />
      <InstallAppButton />
    </div>
  )
}
