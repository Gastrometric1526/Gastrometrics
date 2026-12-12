"use client"

import Link from "next/link"
import { ArrowRight, Upload } from "lucide-react"
import { MarketingHeader } from "@/components/marketing-header"
import { MarketingFooter } from "@/components/marketing-footer"
import { InstallAppButton } from "@/components/install-app-button"
import { Button } from "@/components/ui/button"
import { RealScreen } from "@/components/marketing-ui"
import { useLanguage } from "@/contexts/language-context"
import { LandingRecipeDemo } from "@/components/landing-recipe-demo"
import { PublicReviews } from "@/components/public-reviews"
import {
  LandingButterDemo,
  LandingEcosystemFlow,
  LandingHomeClosing,
  LandingImport,
  LandingPlansSummary,
  LandingUses,
} from "@/components/landing-home"

// Portada en 7 secciones (docs/402, brief del dueño): demostrar por qué vale la pena, no todo
// lo que hace. Portada → un cambio, todas tus recetas → no empiezas de cero (antes del
// ecosistema, docs/256) → de una receta a toda la operación (con el plan de cada bloque,
// docs/330) → tipos de cocina → resumen de planes → cierre. «Pruébalo sin cuenta» sigue aquí
// porque su receta pasa a la cuenta al registrarse (lib/landing-demo-carryover.ts). Lo que
// salió: comparación y riesgo → /about y /planes; horas ahorradas y «Tu tiempo» → la
// calculadora; cifras con fuente → /recursos; preguntas → /planes y /contacto.
export function HomeContent() {
  const { t } = useLanguage()

  return (
    <div className="gm-landing-root min-h-screen bg-background">
      <MarketingHeader />

      <main>
        {/* 1 · Portada: qué es y para qué, un botón principal y una pantalla real. */}
        <section className="relative overflow-hidden">
          <div aria-hidden="true" className="absolute inset-x-0 top-0 h-[520px] bg-[radial-gradient(60%_60%_at_80%_10%,hsl(var(--primary)/0.08),transparent_70%)]" />
          <div className="relative max-w-[1200px] mx-auto px-4 sm:px-6 md:px-10 pt-12 md:pt-20 pb-16 md:pb-24 space-y-12 md:space-y-16">
            <div className="space-y-6 text-center max-w-3xl mx-auto">
              <h1 className="text-[34px] leading-[1.06] md:text-5xl xl:text-[56px] font-semibold tracking-[-0.042em] text-foreground text-balance">
                {t("hp_hero_title")}
              </h1>
              <p className="text-lg text-text-3 max-w-2xl mx-auto text-pretty">{t("hp_hero_desc")}</p>
              {/* No se empieza de cero (pedido del dueño, docs/256): importar se ve desde la portada. */}
              <Link
                href="#importar"
                className="inline-flex items-center gap-2 rounded-md border border-hairline bg-card px-4 py-2 text-sm font-medium text-foreground hover:border-foreground/30"
              >
                <Upload className="h-4 w-4 text-text-3" aria-hidden="true" />
                {t("landing_hero_import_badge")}
              </Link>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                <Link href="/signup">
                  <Button size="lg" className="text-base px-7 h-12">
                    {t("hp_hero_cta")} <ArrowRight className="ml-1.5 h-4 w-4" />
                  </Button>
                </Link>
                <Link href="#demo">
                  <Button size="lg" variant="outline" className="text-base px-7 h-12">
                    {t("hp_hero_how")}
                  </Button>
                </Link>
              </div>
              <p className="text-sm text-text-3">
                {t("hp_hero_micro")} ·{" "}
                <Link href="#calculadora" className="underline underline-offset-4 hover:text-foreground">
                  {t("landing_hero_cta_secondary")}
                </Link>
              </p>
            </div>
            <RealScreen screen="ficha" alt={t("hp_hero_screen_alt")} url="gastrometrics.org/ficha-tecnica" priority className="max-w-5xl mx-auto" />
          </div>
        </section>

        {/* 2 · Un cambio, todas tus recetas actualizadas. */}
        <LandingButterDemo />

        {/* Pruébalo con tu propia receta, sin cuenta (pasa a la cuenta al registrarse). */}
        <LandingRecipeDemo />

        {/* 3 · No necesitas comenzar desde cero. */}
        <LandingImport />

        {/* 4 · De una receta a toda tu operación. */}
        <LandingEcosystemFlow />

        {/* 5 · Una herramienta, diferentes cocinas. */}
        <LandingUses />

        {/* 6 · Empieza con lo que necesitas. */}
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
