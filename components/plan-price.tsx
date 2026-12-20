"use client"

import { Button } from "@/components/ui/button"
import { useLanguage } from "@/contexts/language-context"
import { annualSavingsCents, periodChargeCents, type BillingInterval } from "@/lib/billing-interval"
import { founderPriceCents } from "@/lib/founder-program"

/** «$35», «$12.50»: sin decimales cuando el monto es entero. */
export function usd(cents: number): string {
  return `$${cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2)}`
}

/** Mensual o anual (docs/457): el año cuesta 10 meses. */
export function BillingIntervalToggle({ value, onChange, className }: { value: BillingInterval; onChange: (v: BillingInterval) => void; className?: string }) {
  const { t } = useLanguage()
  return (
    <div role="group" aria-label={t("billing_interval_label")} className={`inline-flex flex-wrap gap-1 rounded-lg border border-border p-1 ${className ?? ""}`} data-testid="billing-interval">
      {(["month", "year"] as const).map((v) => (
        <Button key={v} type="button" size="sm" variant={value === v ? "selected" : "ghost"} aria-pressed={value === v} onClick={() => onChange(v)}>
          {t(v === "month" ? "billing_monthly" : "billing_yearly")}
          {v === "year" && <span className="ml-1.5 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-medium text-primary">{t("billing_two_free")}</span>}
        </Button>
      ))}
    </div>
  )
}

/** Precio de un plan según el intervalo y el precio de fundadora. */
export function PlanPrice({ listLabel, monthlyCents, interval, founder }: { listLabel: string; monthlyCents: number; interval: BillingInterval; founder: boolean }) {
  const { t } = useLanguage()
  if (monthlyCents <= 0) return <p className="text-2xl font-bold text-foreground">{listLabel}</p>
  const per = t(interval === "year" ? "billing_per_year" : "hp_plans_month")
  const list = periodChargeCents(monthlyCents, interval)
  const paidMonthly = founder ? founderPriceCents(monthlyCents) : monthlyCents
  const paid = periodChargeCents(paidMonthly, interval)
  return (
    <div data-testid="plan-price">
      {founder ? (
        <>
          <p className="text-base text-muted-foreground line-through">{usd(list)}{per}</p>
          <div data-testid="founder-price">
            <p className="text-2xl font-bold text-primary">{usd(paid)}{per}</p>
            <p className="text-xs font-medium text-primary">{t("planes_founder_price")}</p>
          </div>
        </>
      ) : (
        <p className="text-2xl font-bold text-foreground">{interval === "year" ? `${usd(paid)}${per}` : listLabel}</p>
      )}
      {interval === "year" && (
        <p className="text-xs text-muted-foreground">
          {t("billing_equals_month").replace("{amount}", usd(Math.round(paid / 12)))} · {t("billing_you_save").replace("{amount}", usd(annualSavingsCents(paidMonthly)))}
        </p>
      )}
    </div>
  )
}
