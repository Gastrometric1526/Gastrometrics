"use client"

import Link from "next/link"
import { ArrowRight, Upload } from "lucide-react"
import { MarketingHeader } from "@/components/marketing-header"
import { MarketingFooter } from "@/components/marketing-footer"
import { InstallAppButton } from "@/components/install-app-button"
import { Button } from "@/components/ui/button"
import { PAGE_WIDTH, PUBLIC_H1 } from "@/components/marketing-ui"
import { useLanguage } from "@/contexts/language-context"
import { PublicReviews } from "@/components/public-reviews"
import { LandingHeroDemo } from "@/components/landing-hero-demo"
import { PublicFaq } from "@/components/public-faq"
import { LandingCompare, LandingProblem } from "@/components/landing-sections"
import {
  LandingButterDemo,
  LandingEcosystemFlow,
  LandingHomeClosing,
  LandingImport,
  LandingPlansSummary,
  LandingTools,
  LandingTrust,
  LandingUses,
} from "@/components/landing-home"

// Portada (docs/452, evaluación que mandó el dueño): qué hace, en una frase, con el producto a la
// vista y sin difuminar → prueba con la mantequilla → tipos de negocio → herramientas gratis →
// importar (docs/256) → cómo se conecta todo (docs/330) → datos de la industria y comparación →
// quién la hizo → planes → preguntas → cierre. La frase del dueño («Una buena cocina también debe
// ser un buen negocio», docs/418) queda como lema.
export function HomeContent() {
  const { t } = useLanguage()

  return (
    <div className="gm-landing-root min-h-screen bg-background">
      <MarketingHeader />

      <main>
        <section className="relative overflow-hidden">
          <div aria-hidden="true" className="absolute inset-x-0 top-0 h-[480px] bg-[radial-gradient(60%_60%_at_50%_0%,hsl(var(--primary)/0.10),transparent_70%)]" />
          <div className={`relative ${PAGE_WIDTH} pt-10 md:pt-16 pb-16 md:pb-24 space-y-10 md:space-y-14`}>
            <div className="space-y-5 text-center max-w-3xl mx-auto">
              <p className="text-sm font-medium text-text-3">{t("hp_hero_title")}</p>
              <h1 className={PUBLIC_H1}>{t("hp_hero_title2")}</h1>
              <p className="text-lg text-text-3 max-w-2xl mx-auto text-pretty">{t("hp_hero_desc2")}</p>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-1">
                <Button asChild size="lg" className="text-base px-7 h-12">
                  <Link href="/signup">
                    {t("hp_hero_cta")} <ArrowRight className="ml-1.5 h-4 w-4" />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline" className="text-base px-7 h-12 bg-card">
                  <Link href="#demo">{t("hp_hero_try")}</Link>
                </Button>
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium text-foreground">{t("hp_hero_micro2")}</p>
                <p className="text-sm text-text-3 max-w-xl mx-auto text-pretty">{t("hp_hero_free_note")}</p>
              </div>
              {/* Importar, en la portada (docs/256). */}
              <Link href="#importar" className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-foreground underline-offset-4 hover:underline">
                <Upload className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                {t("hp_hero_import_line")}
              </Link>
            </div>
            {/* La Ficha Técnica real, armándose sola y sin difuminar. */}
            <div id="ficha" className="scroll-mt-24">
              <LandingHeroDemo />
            </div>
          </div>
        </section>

        <LandingButterDemo />
        <LandingUses />
        <LandingTools />
        <LandingImport />
        <LandingEcosystemFlow />
        <LandingProblem />
        {/* La tabla es larga en el celular: ahí se lee en Producto. */}
        <div className="hidden md:block">
          <LandingCompare />
        </div>

        {/* Opiniones reales (docs/173): solo con 3 o más publicadas con permiso. */}
        <PublicReviews variant="landing" max={3} wrapperClassName="max-w-[1200px] mx-auto px-4 sm:px-6 md:px-10 py-16 md:py-20" />

        <LandingTrust />
        <LandingPlansSummary />
        <PublicFaq groups={["general"]} />
        <p className="-mt-8 pb-16 text-center md:-mt-12 md:pb-24">
          <Link href="/contacto" className="inline-flex min-h-11 items-center gap-1.5 font-medium text-foreground underline underline-offset-4 hover:text-primary">
            {t("hp_faq_more")} <ArrowRight className="h-4 w-4" />
          </Link>
        </p>
        <LandingHomeClosing />
      </main>

      <MarketingFooter />
      <InstallAppButton />
    </div>
  )
}
