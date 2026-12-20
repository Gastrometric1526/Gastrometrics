"use client"

import { MarketingHeader } from "@/components/marketing-header"
import { MarketingFooter } from "@/components/marketing-footer"
import { LandingCompare } from "@/components/landing-sections"
import { LandingHomeClosing } from "@/components/landing-home"

/** /comparativa (docs/457): la tabla Área / Otros sistemas / GastroMetrics, fuera de la portada. */
export function ComparePage() {
  return (
    <div className="min-h-screen bg-background">
      <MarketingHeader />
      <main>
        <h1 className="sr-only">GastroMetrics</h1>
        <LandingCompare />
        <LandingHomeClosing />
      </main>
      <MarketingFooter />
    </div>
  )
}
