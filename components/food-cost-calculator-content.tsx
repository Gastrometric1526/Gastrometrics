"use client"

/**
 * Calculadora pública de food cost y precio de venta (docs/178): gratis y sin registro.
 * Mismas fórmulas que la Ficha Técnica (lib/public-calculator.ts) y llamada a crear cuenta.
 */

import { useState } from "react"
import dynamic from "next/dynamic"
import { LandingHoursSaved } from "@/components/landing-hours-saved"
import { CtaBand, MarketingPage, PageHero } from "@/components/marketing-ui"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useLanguage } from "@/contexts/language-context"
import { CURRENCY_OPTIONS } from "@/lib/currency"
import { publicSalePrice, realCostWithWaste } from "@/lib/public-calculator"

// «Tu tiempo, con tus números» (docs/372) en su propio paquete, como estaba en la portada.
const LandingTimeCalculator = dynamic(() => import("@/components/landing-time-calculator").then((m) => m.LandingTimeCalculator))

const num = (s: string) => {
  const n = parseFloat(s.replace(",", "."))
  return Number.isFinite(n) ? n : 0
}

function NumberField({ id, label, help, value, onChange }: { id: string; label: string; help?: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type="number" inputMode="decimal" min="0" step="any" value={value} onChange={(e) => onChange(e.target.value)} />
      {help && <p className="text-xs text-muted-foreground">{help}</p>}
    </div>
  )
}

export function FoodCostCalculatorContent() {
  const { t } = useLanguage()
  const [currency, setCurrency] = useState("HNL")
  const [cost, setCost] = useState("")
  const [target, setTarget] = useState("30")
  const [isv, setIsv] = useState("0")
  const [commission, setCommission] = useState("0")
  const [purchase, setPurchase] = useState("")
  const [waste, setWaste] = useState("10")

  const symbol = CURRENCY_OPTIONS.find((c) => c.code === currency)?.symbol ?? ""
  const money = (n: number) => `${symbol} ${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

  const result = publicSalePrice({
    unitCost: num(cost),
    targetFoodCostPercent: num(target),
    isvPercent: num(isv),
    commissionPercent: num(commission),
    currencyCode: currency,
  })
  // El mismo precio sin comisión, para mostrar cuánto la sube (docs/235): antes la comisión
  // cambiaba el precio pero «Te queda por plato» seguía igual y parecía no hacer nada.
  const withoutCommission = num(commission) > 0 ? publicSalePrice({ unitCost: num(cost), targetFoodCostPercent: num(target), isvPercent: num(isv), commissionPercent: 0, currencyCode: currency }) : null
  const realCost = realCostWithWaste(num(purchase), num(waste))

  return (
    <MarketingPage>
      <PageHero kicker={t("calc_kicker")} title={t("calc_title")} subtitle={t("calc_subtitle")} compact />
      {/* La herramienta primero (docs/405): en computadora el resultado va al lado de los campos,
          así se ve sin bajar; en el celular, debajo. */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 pb-4 space-y-6">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-lg">{t("calc_price_heading")}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-6 lg:grid-cols-2 lg:items-start">
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label>{t("calc_currency_label")}</Label>
                <Select value={currency} onValueChange={setCurrency}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CURRENCY_OPTIONS.map((c) => (
                      <SelectItem key={c.code} value={c.code}>
                        {c.symbol} · {c.code} — {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <NumberField id="calc-cost" label={t("calc_cost_label")} value={cost} onChange={setCost} />
              <NumberField id="calc-target" label={t("calc_target_label")} help={t("calc_target_help")} value={target} onChange={setTarget} />
              <div className="grid gap-4 sm:grid-cols-2">
                <NumberField id="calc-isv" label={t("calc_isv_label")} help={t("calc_isv_help")} value={isv} onChange={setIsv} />
                <NumberField id="calc-commission" label={t("calc_commission_label")} help={t("calc_commission_help")} value={commission} onChange={setCommission} />
              </div>
            </div>
            <div className="space-y-3 lg:sticky lg:top-6">
              <div className="rounded-lg border border-primary/20 bg-primary/5 p-4 space-y-3" aria-live="polite">
                {result ? (
                  <>
                    <div>
                      <p className="text-sm text-muted-foreground">{t("calc_result_price")}</p>
                      <p className="text-3xl font-semibold tabular-nums text-foreground">{money(result.price)}</p>
                      <p className="text-xs text-muted-foreground">
                        {t("calc_result_rounded_note").replace("{step}", `${symbol} ${result.step}`).replace("{raw}", money(result.beforeRounding))}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <p className="text-muted-foreground">{t("calc_result_profit")}</p>
                        <p className="font-semibold tabular-nums">{money(result.profit)}</p>
                        <p className="text-xs text-muted-foreground">{t("calc_result_profit_help")}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">{t("calc_result_foodcost")}</p>
                        <p className="font-semibold tabular-nums">{result.realFoodCostPercent.toFixed(1)} %</p>
                      </div>
                      {result.commission > 0 && (
                        <div>
                          <p className="text-muted-foreground">{t("calc_result_commission").replace("{percent}", String(num(commission)))}</p>
                          <p className="font-semibold tabular-nums">{money(result.commission)}</p>
                        </div>
                      )}
                      {result.tax > 0 && (
                        <div>
                          <p className="text-muted-foreground">{t("calc_result_tax")}</p>
                          <p className="font-semibold tabular-nums">{money(result.tax)}</p>
                        </div>
                      )}
                    </div>
                    {withoutCommission && result.commission > 0 && (
                      <p className="text-xs text-muted-foreground">
                        {t("calc_commission_effect")
                          .replace("{base}", money(withoutCommission.price))
                          .replace("{price}", money(result.price))
                          .replace("{commission}", money(result.commission))}
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">{t("calc_empty")}</p>
                )}
              </div>
              <p className="text-xs text-muted-foreground">{t("calc_formula")}</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-lg">{t("calc_waste_heading")}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-6 lg:grid-cols-2 lg:items-start">
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">{t("calc_waste_intro")}</p>
              <NumberField id="calc-purchase" label={t("calc_purchase_label")} value={purchase} onChange={setPurchase} />
              <NumberField id="calc-waste" label={t("calc_waste_label")} help={t("calc_waste_help")} value={waste} onChange={setWaste} />
            </div>
            <div className="space-y-3">
              <div className="rounded-lg border border-primary/20 bg-primary/5 p-4" aria-live="polite">
                <p className="text-sm text-muted-foreground">{t("calc_waste_result")}</p>
                <p className="text-3xl font-semibold tabular-nums text-foreground">{realCost ? money(realCost) : "—"}</p>
              </div>
              <p className="text-xs text-muted-foreground">{t("calc_waste_formula")}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Horas ahorradas y tu tiempo (antes en la portada, docs/402). */}
      <LandingHoursSaved />
      <LandingTimeCalculator />

      {/* La invitación, al final y discreta (docs/405). */}
      <CtaBand
        quiet
        title={t("calc_cta_title")}
        desc={t("calc_cta_body")}
        primary={{ href: "/signup", label: t("calc_cta_button") }}
        note={t("calc_cta_note")}
      />
    </MarketingPage>
  )
}
