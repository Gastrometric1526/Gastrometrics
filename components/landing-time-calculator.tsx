"use client"

/**
 * «Tu tiempo, con tus números» (docs/372). La portada no promete horas: no hay datos
 * independientes de cuánto ahorra una app de costeo. La persona pone sus números y ve cuánto
 * tarda en rehacer a mano las fichas que toca cada cambio de precio, con la suposición a la
 * vista y editable. Mismas cuentas que lib/time-estimate.ts (con pruebas calculadas a mano).
 */

import { useEffect, useState } from "react"
import { Clock } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useLanguage } from "@/contexts/language-context"
import { CURRENCY_OPTIONS } from "@/lib/currency"
import { estimateRecalcTime } from "@/lib/time-estimate"
import { SectionHeading } from "@/components/marketing-ui"

/** Moneda que se propone según el idioma con que llega la persona; se puede cambiar. */
export const CURRENCY_BY_LANGUAGE: Record<string, string> = { es: "HNL", en: "USD", da: "DKK", fr: "EUR", pt: "BRL", zh: "CNY" }

const num = (s: string) => {
  const n = parseFloat(s.replace(",", "."))
  return Number.isFinite(n) ? n : 0
}

const fmt = (n: number, decimals: number) => n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: decimals })

function NumberField({ id, label, help, value, onChange }: { id: string; label: string; help?: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type="number" inputMode="decimal" min="0" step="any" value={value} onChange={(e) => onChange(e.target.value)} />
      {help && <p className="text-xs text-text-4">{help}</p>}
    </div>
  )
}

export function LandingTimeCalculator() {
  const { t, language } = useLanguage()
  const [recipes, setRecipes] = useState("40")
  const [changes, setChanges] = useState("8")
  const [minutes, setMinutes] = useState("6")
  const [share, setShare] = useState("25")
  const [hourly, setHourly] = useState("")
  const [currency, setCurrency] = useState(CURRENCY_BY_LANGUAGE[language] ?? "USD")
  const [currencyTouched, setCurrencyTouched] = useState(false)

  // Si cambia el idioma y la persona no eligió moneda, se propone la de ese idioma.
  useEffect(() => {
    if (!currencyTouched) setCurrency(CURRENCY_BY_LANGUAGE[language] ?? "USD")
  }, [language, currencyTouched])

  const r = estimateRecalcTime({
    recipes: num(recipes),
    priceChangesPerMonth: num(changes),
    minutesPerSheet: num(minutes),
    shareOfRecipesPerIngredient: num(share) / 100,
    hourlyValue: num(hourly),
  })
  const symbol = CURRENCY_OPTIONS.find((c) => c.code === currency)?.symbol ?? ""

  return (
    <section id="tu-tiempo" className="max-w-[1200px] mx-auto px-4 sm:px-6 md:px-10 py-16 md:py-24 space-y-10 scroll-mt-20">
      <SectionHeading kicker={t("landing_time_kicker")} title={t("landing_time_title")} subtitle={t("landing_time_subtitle")} />
      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr] items-start">
        <div className="rounded-2xl border border-hairline bg-card p-4 sm:p-6 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <NumberField id="time-recipes" label={t("landing_time_recipes")} value={recipes} onChange={setRecipes} />
            <NumberField id="time-changes" label={t("landing_time_changes")} value={changes} onChange={setChanges} />
            <NumberField id="time-minutes" label={t("landing_time_minutes")} value={minutes} onChange={setMinutes} />
            <NumberField id="time-share" label={t("landing_time_share")} help={t("landing_time_share_help")} value={share} onChange={setShare} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="time-currency">{t("calc_currency_label")}</Label>
              <Select
                value={currency}
                onValueChange={(v) => {
                  setCurrency(v)
                  setCurrencyTouched(true)
                }}
              >
                <SelectTrigger id="time-currency">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CURRENCY_OPTIONS.map((c) => (
                    <SelectItem key={c.code} value={c.code}>
                      {c.symbol} · {c.code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <NumberField id="time-hourly" label={t("landing_time_hourly")} value={hourly} onChange={setHourly} />
          </div>
        </div>

        <div className="rounded-2xl border border-hairline bg-canvas-alt p-4 sm:p-6 space-y-3" aria-live="polite">
          <Clock className="h-6 w-6 text-primary" aria-hidden />
          <p className="text-4xl font-semibold tracking-[-0.03em] text-primary tabular-nums">≈ {fmt(r.hoursPerMonth, 1)} h</p>
          <p className="text-foreground leading-snug">{t("landing_time_result")}</p>
          <p className="text-sm text-text-3">{t("landing_time_sheets").replace("{n}", fmt(r.sheetsPerChange, 0))}</p>
          {r.valuePerMonth !== null && (
            <p className="text-lg font-semibold text-foreground tabular-nums">
              {t("landing_time_value").replace("{money}", `${symbol} ${fmt(r.valuePerMonth, 2)}`)}
            </p>
          )}
          <p className="text-xs text-text-4 pt-2 border-t border-hairline">{t("landing_time_note")}</p>
        </div>
      </div>
    </section>
  )
}
