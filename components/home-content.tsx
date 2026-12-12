"use client"

import Link from "next/link"
import { ArrowRight, Check, Upload } from "lucide-react"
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
// animaciones y un poquito de datos gastronómicos». Portada con la app en uso de fondo, el
// titular del dueño («Una buena cocina también debe ser un buen negocio»: lo que la persona
// consigue, sin prometer resultados) e importar justo debajo (docs/256) → la Ficha armándose sola (docs/196) → datos de la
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
              <h1 className={PUBLIC_H1}>{t("hp_hero_title")}</h1>
              {/* Importar, justo debajo del titular (docs/256, docs/418). */}
              <Link
                href="#importar"
                className="mx-auto flex max-w-2xl flex-col items-center gap-2.5 rounded-2xl border border-primary/30 bg-card/90 px-4 py-3 shadow-sm hover:border-primary/60 sm:px-5"
              >
                <span className="inline-flex items-center gap-2 text-base font-semibold text-foreground text-balance">
                  <Upload className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  {t("hp_hero_import_line")}
                </span>
                <span className="flex flex-wrap justify-center gap-1.5">
                  {["Excel", "CSV", "PDF", t("hp_fmt_photo"), t("hp_fmt_receipt"), t("hp_fmt_text")].map((f) => (
                    <span key={f} className="rounded-full border border-hairline bg-canvas-alt px-2.5 py-0.5 text-xs font-medium text-foreground">
                      {f}
                    </span>
                  ))}
                </span>
              </Link>
              <p className="text-lg text-foreground/80 max-w-2xl mx-auto text-pretty">{t("hp_hero_desc")}</p>
              <ul className="mx-auto grid w-fit grid-cols-2 gap-x-4 gap-y-2 text-left text-sm font-medium text-foreground sm:flex sm:w-auto sm:flex-wrap sm:justify-center sm:gap-x-5">
                {(["hp_hero_point_costs", "hp_hero_point_margins", "hp_hero_point_resources", "hp_hero_point_finances"] as const).map((k) => (
                  <li key={k} className="inline-flex items-center gap-1.5">
                    <Check className="h-4 w-4 text-primary" aria-hidden="true" />
                    {t(k)}
                  </li>
                ))}
              </ul>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                <Link href="/signup">
                  <Button size="lg" className="text-base px-7 h-12">
                    {t("hp_hero_cta_start")} <ArrowRight className="ml-1.5 h-4 w-4" />
                  </Button>
                </Link>
                <Link href="#ficha">
                  <Button size="lg" variant="outline" className="text-base px-7 h-12 bg-card">
                    {t("hp_hero_how")}
                  </Button>
                </Link>
              </div>
              <p className="text-sm text-foreground/75">{t("hp_hero_micro")}</p>
              <p className="text-sm italic text-foreground/75">{t("hp_hero_signature")}</p>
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
