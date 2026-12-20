"use client"

/**
 * Qué pide el país del negocio en sus facturas (docs/449): documento, corrección, cambios con
 * fecha y qué parte hace GastroMetrics. Informa; nunca dice que la app cumple por el negocio.
 */
import { ExternalLink } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import { formatDate, toIsoDate } from "@/lib/date-format"
import { fiscalCountry, fiscalLevel, missingIssuerData } from "@/lib/fiscal-countries"
import { getPdfBranding } from "@/lib/pdf/pdf-branding"
import { useAllBusinesses } from "@/lib/storage/businesses"
import type { TranslationKey } from "@/lib/i18n/translations"

const CHECKED_ON = "2026-12-20"
const MISSING_LABEL: Record<"legalName" | "taxId" | "address", TranslationKey> = { legalName: "pdf_docs_legal_name", taxId: "pdf_docs_tax_id", address: "pdf_docs_address" }

export function FiscalCountryCard({ country, chargesTax, businessId }: { country: string | undefined; chargesTax: boolean; businessId?: string | null }) {
  const { t } = useLanguage()
  useAllBusinesses() // se actualiza al guardar los datos del negocio
  const c = fiscalCountry(country)
  if (!c) return null
  const missing = missingIssuerData(getPdfBranding(businessId).fiscal)
  const rows: [string, string][] = [
    [t("fiscal_tax_id"), c.taxIdName],
    [t("fiscal_document"), c.document],
    [t("fiscal_corrective"), c.corrective],
    ...(c.keepYears ? [[t("fiscal_keep"), t("fiscal_keep_years").replace("{n}", String(c.keepYears))] as [string, string]] : []),
  ]
  return (
    <section data-fiscal-country={country} className="space-y-3 rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-medium">{t("fiscal_title")}</h4>
        <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">{t(`fiscal_level_${fiscalLevel(chargesTax)}`)}</span>
      </div>
      <p className="text-sm">{t(`fiscal_rule_${country}` as TranslationKey)}</p>
      <dl className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label} className="flex min-w-0 flex-wrap justify-between gap-x-3 border-b border-hairline pb-1.5">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      {c.changes?.map((from, i) => (
        <p key={from} className="text-sm">
          <strong className={from > toIsoDate(new Date()) ? "text-warning" : undefined}>{t("fiscal_from").replace("{date}", formatDate(from))}: </strong>
          {t(`fiscal_change_${country}_${i}` as TranslationKey)}
        </p>
      ))}
      {c.certifiedTill && <p className="text-sm text-warning">{t("fiscal_till_warning")}</p>}
      {missing.length > 0 && <p className="text-sm">{t("fiscal_missing").replace("{list}", missing.map((k) => t(MISSING_LABEL[k])).join(", "))}</p>}
      <p className="text-xs text-muted-foreground">
        {t("fiscal_not_issued")} {t("fiscal_checked").replace("{date}", formatDate(CHECKED_ON))}{" "}
        <a href={c.site} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary underline underline-offset-2">
          {t("fiscal_source")}
          <ExternalLink className="h-3 w-3" />
        </a>
      </p>
    </section>
  )
}
