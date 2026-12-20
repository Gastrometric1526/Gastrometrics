"use client"

/** Página de una herramienta gratis y la lista de todas (docs/452). */

import { CtaBand, MarketingPage, PAGE_WIDTH, PUBLIC_H2, PageHero } from "@/components/marketing-ui"
import { Card, CardContent } from "@/components/ui/card"
import { TOOL_COMPONENTS } from "@/components/tools/free-tools"
import { useUsedOnce } from "@/components/tools/tool-fields"
import { ToolList } from "@/components/tools/tool-list"
import { useLanguage } from "@/contexts/language-context"
import type { ToolKey } from "@/lib/free-tools"

function ToolCta() {
  const { t } = useLanguage()
  return <CtaBand quiet title={t("tools_cta_title")} desc={t("tools_cta_desc")} primary={{ href: "/signup", label: t("hp_hero_cta") }} note={t("hp_hero_micro2")} />
}

export function ToolPage({ tool }: { tool: Exclude<ToolKey, "foodcost"> }) {
  const { t } = useLanguage()
  const used = useUsedOnce("tool_used")
  const Tool = TOOL_COMPONENTS[tool]
  return (
    <MarketingPage>
      <PageHero back={{ href: "/herramientas", label: t("tools_all") }} title={t(`tool_${tool}_title`)} subtitle={t(`tool_${tool}_desc`)} compact />
      <div className="max-w-5xl mx-auto px-4 sm:px-6 pb-12">
        <Card>
          {/* Escribir en cualquier campo cuenta como uso, una vez por visita. */}
          <CardContent className="pt-6" onInput={used}>
            <Tool />
          </CardContent>
        </Card>
      </div>
      <section className={`${PAGE_WIDTH} pb-12 space-y-6`}>
        <h2 className={`${PUBLIC_H2} text-foreground`}>{t("tools_other")}</h2>
        <ToolList except={tool} />
      </section>
      <ToolCta />
    </MarketingPage>
  )
}

export function ToolsIndex() {
  const { t } = useLanguage()
  return (
    <MarketingPage>
      <PageHero title={t("tools_title")} subtitle={t("tools_sub")} compact />
      <div className={`${PAGE_WIDTH} pb-12`}>
        <ToolList />
      </div>
      <ToolCta />
    </MarketingPage>
  )
}
