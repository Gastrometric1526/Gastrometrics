"use client"

import Link from "next/link"
import { Check, Minus } from "lucide-react"
import { SectionHeading } from "@/components/marketing-ui"
import { useLanguage } from "@/contexts/language-context"
import type { TranslationKey } from "@/lib/i18n/translations"
import { PLAN_COMPARISON, type ComparisonValue } from "@/lib/plan-comparison"
import { SCANNER_RELEASE_READY } from "@/lib/scanner-publication"
import { scannerReleaseCopy, scannerComparisonValues } from "@/lib/i18n/scanner-release-copy"
import { getLocalizedPlans } from "@/lib/plans"

/**
 * Tabla para comparar los 5 planes, función por función (docs/403). Componente propio: NO es
 * PlansGrid (ese lo usan también el pago y Mi Plan). En computadora la fila de planes queda fija
 * al bajar; en el celular la tabla se desliza de lado con la primera columna fija.
 */
export function PlansComparison() {
  const { t, language } = useLanguage()
  const plans = getLocalizedPlans(language)
  const scanner = scannerReleaseCopy(language)

  const cell = (v: ComparisonValue) =>
    typeof v === "number" ? (
      <span className="font-medium tabular-nums text-foreground">{v}</span>
    ) : v ? (
      <>
        <Check className="mx-auto h-5 w-5 text-foreground" aria-hidden="true" />
        <span className="sr-only">{t("pc_included")}</span>
      </>
    ) : (
      <>
        <Minus className="mx-auto h-4 w-4 text-text-4" aria-hidden="true" />
        <span className="sr-only">{t("pc_not_included")}</span>
      </>
    )

  return (
    <section id="comparar" className="scroll-mt-24">
      <div className="pt-16 md:pt-20 space-y-8">
        <SectionHeading title={t("pc_title")} subtitle={t("pc_subtitle")} center />
        <div className="overflow-x-auto rounded-xl border border-hairline bg-card md:overflow-visible">
          <table className="w-full min-w-[720px] border-collapse text-sm">
            <caption className="sr-only">{t("pc_title")}</caption>
            <thead className="md:sticky md:top-0 md:z-10">
              <tr className="bg-card">
                <th scope="col" className="sticky left-0 z-10 bg-card p-3 text-left font-medium text-text-3 w-[34%] md:static">
                  {t("pc_feature")}
                </th>
                {plans.map((plan) => (
                  <th key={plan.slug} scope="col" className="p-3 text-center align-bottom border-b border-hairline">
                    <span className="block font-semibold text-foreground">{plan.name}</span>
                    <span className="block text-xs font-normal text-text-3 tabular-nums">
                      {plan.priceUsdCents === 0 ? t("hp_plans_free") : `$${(plan.priceUsdCents / 100).toFixed(0)}${t("hp_plans_month")}`}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            {PLAN_COMPARISON.map((group) => (
              <tbody key={group.id}>
                <tr>
                  <th
                    scope="colgroup"
                    colSpan={plans.length + 1}
                    className="bg-canvas-alt px-3 py-2 text-left text-xs font-semibold text-text-3 border-y border-hairline"
                  >
                    {t(`pc_group_${group.id}` as TranslationKey)}
                  </th>
                </tr>
                {group.rows.map((row) => {
                  const label = t(`pc_row_${row.id}` as TranslationKey)
                  return (
                    <tr key={row.id} className="border-b border-hairline last:border-b-0">
                      <th scope="row" className="sticky left-0 bg-card p-3 text-left font-normal text-foreground md:static">
                        {row.href ? (
                          <Link href={row.href} className="underline decoration-hairline underline-offset-4 hover:decoration-foreground">
                            {label}
                          </Link>
                        ) : (
                          label
                        )}
                      </th>
                      {plans.map((plan) => (
                        <td key={plan.slug} className="p-3 text-center">
                          {cell(row.value(plan))}
                        </td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            ))}
            {SCANNER_RELEASE_READY&&<tbody data-testid="scanner-plan-comparison">
              <tr><th scope="colgroup" colSpan={plans.length+1} className="bg-canvas-alt px-3 py-2 text-left text-xs font-semibold text-text-3 border-y border-hairline">{scanner.planGroup}</th></tr>
              {scanner.rows.map((label,i)=><tr key={i} className="border-b border-hairline last:border-b-0">
                <th scope="row" className="sticky left-0 bg-card p-3 text-left font-normal text-foreground md:static">{label}</th>
                {plans.map(plan=><td key={plan.slug} className="p-3 text-center">{cell(scannerComparisonValues(plan)[i])}</td>)}
              </tr>)}
            </tbody>}
          </table>
        </div>
        <p className="text-center text-xs text-text-3">{t("pc_note")}</p>
        {SCANNER_RELEASE_READY&&<p className="text-center text-xs text-text-3">{scanner.planNote}</p>}
      </div>
    </section>
  )
}
