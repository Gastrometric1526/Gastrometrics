"use client"

/**
 * «Precio de venta e impuestos» de la Ficha Técnica (docs/434, docs/437): el precio con o sin
 * impuesto, la categoría, y qué queda: venta neta + impuesto = lo que paga el cliente, con Food
 * Cost, margen y markup sobre la venta neta. Sale solo en negocios con perfil fiscal que cobran
 * impuesto, nunca en subrecetas. Una receta guardada con la regla de antes no cambia sola: aquí
 * se ve qué cambiaría y la persona decide.
 */

import { useEffect, useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { CalcHelp } from "@/components/calc-help"
import { useLanguage } from "@/contexts/language-context"
import { formatCurrency } from "@/lib/currency"
import { customerPaysFor, priceTaxPercent, taxPercentInPrice } from "@/lib/recipe-tax"
import { taxIncludedIn } from "@/lib/food-cost-pricing"
import { categoryFor, percentAt, taxCategoryOf, type TaxProfile } from "@/lib/tax"
import { unitCostPercent, unitMarginAmount, unitMarginPercent } from "@/lib/recipe-pricing"
import { toIsoDate } from "@/lib/date-format"
import type { Recipe } from "@/types/recipe"
import { cn } from "@/lib/utils"

const AUTO = "__auto"
const pct = (n: number) => `${n.toFixed(1)} %`
const round2 = (n: number) => Math.round(n * 100) / 100

export function PriceTaxSection({
  profile,
  recipe,
  price,
  suggestedPrice,
  unitCost,
  editable,
  onPrice,
  onCategory,
  onAdopt,
}: {
  profile: TaxProfile
  /** La receta con su método, impuesto, comisión y clasificación de ahora mismo. */
  recipe: Recipe
  /** Precio guardado (con o sin impuesto según `recipe.taxMode`). */
  price: number
  suggestedPrice: number
  unitCost: number
  editable: boolean
  /** Precio escrito, ya en la forma en que se guarda; "" vuelve al sugerido. */
  onPrice: (value: string) => void
  onCategory: (id: string | undefined) => void
  /** Pasa una receta de antes al perfil, sin cambiar su precio. */
  onAdopt: () => void
}) {
  const { t } = useLanguage()
  const today = toIsoDate(new Date())
  const added = recipe.taxMode === "added"
  const [withTax, setWithTax] = useState(!added)
  useEffect(() => setWithTax(!added), [added])
  const [typing, setTyping] = useState<string | null>(null)

  const percent = priceTaxPercent(recipe)
  const category = taxCategoryOf(profile, recipe)
  const auto = categoryFor(profile, recipe.classification)
  const label = (c: { name: string; rates: { percent: number; from: string }[] } | undefined) => (c ? `${c.name} · ${percentAt(c as never, today)} %` : "")

  if (!recipe.taxMode) {
    // Receta de antes: nada cambia hasta que la persona acepte, viendo qué cambia.
    const next: Recipe = { ...recipe, taxMode: "included", isv: category ? percentAt(category, today) : 0 }
    const rows: [string, string, string][] = [
      [t("ficha_tax_tax"), formatCurrency(taxIncludedIn(price, taxPercentInPrice(recipe))), formatCurrency(taxIncludedIn(price, taxPercentInPrice(next)))],
      [t("ficha_tecnica_food_cost_percent_label"), pct(unitCostPercent(recipe, price, unitCost)), pct(unitCostPercent(next, price, unitCost))],
      [t("ficha_tecnica_field_contribution_margin"), pct(unitMarginPercent(recipe, price, unitCost)), pct(unitMarginPercent(next, price, unitCost))],
    ]
    if (!editable || !(price > 0)) return null
    return (
      <Card className="w-full mx-auto" data-tour="ficha-price-tax" data-testid="ficha-tax-adopt">
        <CardHeader className="px-3 sm:px-6">
          <CardTitle>{t("ficha_tax_title")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 px-3 sm:px-6">
          <p className="text-sm text-muted-foreground">
            {t("ficha_tax_adopt_desc").replace("{category}", label(category)).replace("{price}", formatCurrency(price))}
          </p>
          <dl className="max-w-xl divide-y text-sm">
            <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-4 py-2 text-xs text-muted-foreground sm:gap-x-8">
              <span />
              <span className="w-20 text-right">{t("ficha_tax_now")}</span>
              <span className="w-20 text-right">{t("ficha_tax_after")}</span>
            </div>
            {rows.map(([name, now, after]) => (
              <div key={name} className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-4 py-2 sm:gap-x-8">
                <dt>{name}</dt>
                <dd className="w-20 text-right tabular-nums text-muted-foreground">{now}</dd>
                <dd className="w-20 text-right font-medium tabular-nums">{after}</dd>
              </div>
            ))}
          </dl>
          <Button type="button" variant="outline" onClick={onAdopt} className="h-auto min-h-10 w-full whitespace-normal sm:w-auto">
            {t("ficha_tax_adopt_cta")}
          </Button>
        </CardContent>
      </Card>
    )
  }

  const factor = 1 + percent / 100
  const gross = customerPaysFor(recipe, price)
  const net = price - taxIncludedIn(price, taxPercentInPrice(recipe))
  const tax = gross - net
  // De lo guardado a lo que se ve escrito, y de vuelta.
  const shown = (stored: number) => round2(withTax === !added ? stored : withTax ? stored * factor : stored / factor)
  const store = (text: string) => {
    const n = Number.parseFloat(text)
    if (!(n > 0)) return onPrice("")
    onPrice(String(withTax === !added ? n : round2(withTax ? n / factor : n * factor)))
  }
  const commission = net - unitCost - unitMarginAmount(recipe, price, unitCost)
  const costPct = unitCostPercent(recipe, price, unitCost)
  const marginPct = unitMarginPercent(recipe, price, unitCost)
  const markup = unitCost > 0 ? ((net - unitCost) / unitCost) * 100 : 0
  const custom = recipe.customUnitPrice !== undefined

  return (
    <Card className="w-full mx-auto" data-tour="ficha-price-tax">
      <CardHeader className="px-3 sm:px-6">
        <CardTitle>{t("ficha_tax_title")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6 px-3 sm:px-6">
        <div className="grid gap-4 sm:grid-cols-2 sm:gap-6">
          <div className="space-y-2">
            <Label htmlFor="ficha-tax-price">{t("ficha_tax_price")}</Label>
            {editable ? (
              <Input
                id="ficha-tax-price"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                className="tabular-nums"
                value={typing ?? (custom ? String(shown(price)) : "")}
                placeholder={suggestedPrice > 0 ? shown(suggestedPrice).toFixed(2) : "0"}
                onChange={(e) => {
                  setTyping(e.target.value)
                  store(e.target.value)
                }}
                onBlur={() => setTyping(null)}
              />
            ) : (
              <p className="text-lg font-semibold tabular-nums">{formatCurrency(shown(price))}</p>
            )}
            <div role="radiogroup" aria-label={t("ficha_tax_price")} className="flex gap-1 rounded-md border p-1">
              {[true, false].map((v) => (
                <button
                  key={String(v)}
                  type="button"
                  role="radio"
                  aria-checked={withTax === v}
                  onClick={() => {
                    setTyping(null)
                    setWithTax(v)
                  }}
                  className={cn("min-h-9 flex-1 rounded px-2 text-sm transition-colors", withTax === v ? "bg-primary/10 font-medium text-primary" : "text-muted-foreground hover:bg-muted")}
                >
                  {t(v ? "ficha_tax_with" : "ficha_tax_without")}
                </button>
              ))}
            </div>
            {editable && custom && suggestedPrice > 0 && (
              <p className="text-xs text-muted-foreground">
                {t("ficha_tecnica_suggested_label")}: {formatCurrency(shown(suggestedPrice))}
              </p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="ficha-tax-category">{t("ficha_tax_category")}</Label>
            {editable ? (
              <Select value={recipe.taxCategoryId && category?.id === recipe.taxCategoryId ? recipe.taxCategoryId : AUTO} onValueChange={(v) => onCategory(v === AUTO ? undefined : v)}>
                <SelectTrigger id="ficha-tax-category" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={AUTO}>{label(auto)}</SelectItem>
                  {profile.categories
                    .filter((c) => c.id !== auto?.id)
                    .map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {label(c)}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            ) : (
              <p className="text-sm">{label(category)}</p>
            )}
            {editable && <p className="text-xs text-muted-foreground">{t("ficha_tax_category_hint")}</p>}
          </div>
        </div>

        {price > 0 && (
          <>
            <dl className="divide-y border-y text-sm sm:max-w-md">
              <div className="flex justify-between gap-4 py-2">
                <dt className="text-muted-foreground">{t("ficha_tax_net")}</dt>
                <dd className="tabular-nums">{formatCurrency(net)}</dd>
              </div>
              <div className="flex justify-between gap-4 py-2">
                <dt className="text-muted-foreground">
                  + {t("ficha_tax_tax")} ({percent} %)
                </dt>
                <dd className="tabular-nums">{formatCurrency(tax)}</dd>
              </div>
              <div className="flex justify-between gap-4 py-2 text-base font-semibold">
                <dt>{t("ficha_tax_customer")}</dt>
                <dd className="tabular-nums" data-testid="ficha-tax-gross">{formatCurrency(gross)}</dd>
              </div>
            </dl>
            {unitCost > 0 && (
              <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                {[
                  { name: t("ficha_tecnica_food_cost_percent_label"), value: costPct, formula: `${formatCurrency(unitCost)} ÷ ${formatCurrency(net)} = ${pct(costPct)}`, note: t("ficha_tax_help_cost") },
                  {
                    name: t("ficha_tecnica_field_contribution_margin"),
                    value: marginPct,
                    formula: `(${formatCurrency(net)} − ${formatCurrency(unitCost)}${commission > 0.004 ? ` − ${formatCurrency(commission)}` : ""}) ÷ ${formatCurrency(net)} = ${pct(marginPct)}`,
                    note: t(commission > 0.004 ? "ficha_tax_help_margin_commission" : "ficha_tax_help_margin"),
                  },
                  { name: t("ficha_tax_markup"), value: markup, formula: `(${formatCurrency(net)} − ${formatCurrency(unitCost)}) ÷ ${formatCurrency(unitCost)} = ${pct(markup)}`, note: t("ficha_tax_help_markup") },
                ].map((k) => (
                  <div key={k.name}>
                    <dt className="flex items-center gap-1 text-sm text-muted-foreground">
                      {k.name}
                      <CalcHelp title={k.name} steps={[{ label: k.name, formula: k.formula, note: k.note }]} />
                    </dt>
                    <dd className="text-xl font-semibold tabular-nums">{pct(k.value)}</dd>
                  </div>
                ))}
              </dl>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
