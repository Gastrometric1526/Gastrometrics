"use client"

/**
 * Precio por canal de un plato, un menú o un producto (docs/446): un precio propio para cada
 * canal o, si se deja vacío, el de carta con el ajuste del canal. Quien ve costos ve también
 * cuánto le queda después del impuesto, la comisión, el empaque y el costo.
 */
import { useState } from "react"
import { CalcHelp } from "@/components/calc-help"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { NumericInput } from "@/components/ui/numeric-input"
import { useLanguage } from "@/contexts/language-context"
import { useToast } from "@/hooks/use-toast"
import { formatCurrency, getCurrentCurrencyCode } from "@/lib/currency"
import { toIsoDate } from "@/lib/date-format"
import { channelLabel, channelOptions, channelResult, channelTaxSpec, cleanChannelPrices, editChannelPrice, sellingPrice, type ChannelPrices } from "@/lib/sales-channels"
import { useChannelProfile } from "@/lib/storage/sales-channels"
import { useTaxProfile } from "@/lib/storage/tax-profile"
import { taxSpecFor } from "@/lib/tax"
import type { Menu } from "@/lib/types/menus"
import type { Recipe } from "@/types/recipe"

export interface ChannelPriceTarget {
  name: string
  /** Precio de carta. */
  price: number
  /** null = sin costo conocido. */
  cost: number | null
  channelPrices?: ChannelPrices
  /** De dónde sale su impuesto. */
  recipe?: Recipe
  menu?: Menu
}

export function ChannelPricesDialog({ target, businessId, recipes, seeCosts, onClose, onSave }: {
  target: ChannelPriceTarget
  businessId: string | null
  recipes: Recipe[]
  seeCosts: boolean
  onClose: () => void
  onSave: (prices: ChannelPrices | undefined) => Promise<unknown>
}) {
  const { t } = useLanguage()
  const { toast } = useToast()
  const profile = useChannelProfile(businessId)
  const taxProfile = useTaxProfile(businessId)
  const [prices, setPrices] = useState<ChannelPrices>(() => ({ ...target.channelPrices }))
  const [saving, setSaving] = useState(false)
  const currency = getCurrentCurrencyCode()
  const today = toIsoDate(new Date())
  const spec = taxSpecFor(target.menu ? { menu: target.menu } : { recipe: target.recipe }, recipes, taxProfile, today)

  const save = async () => {
    setSaving(true)
    try {
      await onSave(cleanChannelPrices(prices))
      toast({ title: t("chprice_saved") })
      onClose()
    } catch (error) {
      console.error("[canales] No se pudo guardar el precio:", error)
      toast({ title: t("chprice_error"), variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-md grid-cols-[minmax(0,1fr)] overflow-y-auto" data-testid="channel-prices">
        <DialogHeader>
          <DialogTitle>{t("chprice_action")}</DialogTitle>
          <DialogDescription>{t("chprice_desc").replace("{name}", target.name)}</DialogDescription>
        </DialogHeader>
        <div>
          <p className="flex flex-wrap justify-between gap-2 rounded-lg bg-muted/40 border border-border p-3 text-sm">
            <span className="text-muted-foreground">{t("chprice_base")}</span>
            <span className="font-medium tabular-nums">{formatCurrency(target.price)}</span>
          </p>
          <p className="mb-2 mt-4 text-sm text-muted-foreground">{t("chprice_inherit_hint")}</p>
          <ul className="divide-y divide-border border-y border-border">
            {channelOptions(profile).map((rule) => {
              const name = channelLabel(rule.id, t as (k: string) => string, profile)
              const price = sellingPrice({ price: target.price, channelPrices: prices }, rule.id, profile, currency)
              const r = channelResult({ price, tax: channelTaxSpec(spec, rule, taxProfile, today), rule, cost: target.cost })
              const money = formatCurrency
              const inherited = sellingPrice({ price: target.price }, rule.id, profile, currency)
              const hasOverride = Number.isFinite(prices[rule.id]) && prices[rule.id] > 0
              return (
                <li key={rule.id} className="space-y-1.5 py-3" data-channel={rule.id}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label htmlFor={`chprice-${rule.id}`} className="min-w-0 break-words font-medium">{name}</Label>
                    <span className="text-sm font-semibold tabular-nums">{money(price)}</span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">{t(hasOverride ? "chprice_override" : "chprice_inherited")}</span>
                    <NumericInput
                      id={`chprice-${rule.id}`}
                      className="w-32 max-w-full text-right tabular-nums"
                      value={hasOverride ? prices[rule.id] : ""}
                      placeholder={String(inherited)}
                      onValueChange={(v) => setPrices(p => editChannelPrice(p, rule.id, Number(v)))}
                    />
                    {hasOverride && <Button type="button" size="sm" variant="ghost" className="h-9 text-xs" onClick={() => setPrices(p => editChannelPrice(p, rule.id, 0))}>{t("chprice_reset")}</Button>}
                  </div>
                  {seeCosts && r.left !== null && r.left < 0 && (
                    <p className="text-xs font-medium text-destructive">{t("chprice_loss").replace("{amount}", money(Math.abs(r.left)))}</p>
                  )}
                  {seeCosts && (
                    <details className="text-xs tabular-nums text-muted-foreground">
                      <summary className="cursor-pointer rounded-sm py-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">{t("chprice_margin_details")}</summary>
                      <div className="flex flex-wrap items-center justify-between gap-x-3 py-1">
                      {r.left === null || r.costPercent === null ? (
                        <span>{t("products_no_cost")}</span>
                      ) : (
                        <>
                          <span>{t("chprice_cost_percent").replace("{percent}", r.costPercent.toFixed(1))}</span>
                          <span className="flex items-center gap-1">
                            <span className={r.left < 0 ? "font-medium text-destructive" : "font-medium text-foreground"}>
                              {t(r.left < 0 ? "chprice_loss" : "chprice_left").replace("{amount}", money(Math.abs(r.left)))}
                            </span>
                            <CalcHelp
                              title={t("chprice_calc_title").replace("{channel}", name)}
                              steps={[
                                { label: t("chprice_calc_net"), formula: `${money(r.paid)} − ${money(r.paid - r.net)} = ${money(r.net)}` },
                                {
                                  label: t("channels_calc_fee"),
                                  formula: `${money(rule.commissionBase === "net" ? r.net : r.paid)} × ${rule.commissionPercent ?? 0} %${rule.commissionFixed ? ` + ${money(rule.commissionFixed)}` : ""} = ${money(r.fee)}`,
                                  ...(rule.commissionFixed ? { note: t("chprice_calc_fixed_note") } : {}),
                                },
                                ...(r.packaging ? [{ label: t("chprice_calc_packaging"), formula: money(r.packaging) }] : []),
                                { label: t("chprice_calc_cost"), formula: money(target.cost ?? 0) },
                                { label: t("channels_calc_left"), formula: `${money(r.net)} − ${money(r.fee)}${r.packaging ? ` − ${money(r.packaging)}` : ""} − ${money(target.cost ?? 0)} = ${money(r.left)}` },
                              ]}
                            />
                          </span>
                        </>
                      )}
                      </div>
                    </details>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{t("common_cancel")}</Button>
          <Button disabled={saving} onClick={() => void save()}>{t("products_save")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
