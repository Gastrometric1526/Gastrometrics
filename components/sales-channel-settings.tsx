"use client"

/**
 * Configuración → Regional → «Canales de venta» (docs/442): si el negocio atiende en mesas y, por
 * canal, cuánto sube el precio de carta, qué comisión le cobran y qué impuesto lleva. Se guarda
 * solo. Lo vendido antes conserva su precio y su comisión.
 */

import { useEffect, useRef, useState } from "react"
import { v4 as uuidv4 } from "uuid"
import { Plus, Trash2 } from "lucide-react"
import { CalcHelp } from "@/components/calc-help"
import { InfoHint } from "@/components/info-hint"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { NumericInput } from "@/components/ui/numeric-input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { useLanguage } from "@/contexts/language-context"
import { useToast } from "@/hooks/use-toast"
import { formatCurrency, getCurrentCurrencyCode } from "@/lib/currency"
import { toIsoDate } from "@/lib/date-format"
import { useActiveMembership, useFeatureAccess } from "@/lib/plan-access"
import {
  attendsTables,
  channelFee,
  channelLabel,
  channelPrice,
  coverCommissionPercent,
  defaultChannelProfile,
  isOwnChannel,
  MAX_OWN_CHANNELS,
  withTables,
  type ChannelProfile,
  type ChannelRule,
} from "@/lib/sales-channels"
import { saveChannelProfile, useChannelProfile } from "@/lib/storage/sales-channels"
import { useTaxProfile } from "@/lib/storage/tax-profile"
import { percentAt, type TaxCategory } from "@/lib/tax"

const DEFAULT_TAX = "__default__"

export function SalesChannelSettings({ businessId }: { businessId?: string | null }) {
  const { t } = useLanguage()
  const { toast } = useToast()
  const { active: isMember } = useActiveMembership()
  const sells = useFeatureAccess("manual_sales")
  const pos = useFeatureAccess("pos")
  const saved = useChannelProfile(businessId)
  const tax = useTaxProfile(businessId)
  const [draft, setDraft] = useState<ChannelProfile>(saved ?? defaultChannelProfile())
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle")
  const pending = useRef<{ timer: ReturnType<typeof setTimeout>; run: () => void } | null>(null)
  const edited = useRef(false)

  useEffect(() => {
    // Lo que la persona está escribiendo no se reemplaza con lo recién guardado.
    if (!edited.current) setDraft(saved ?? defaultChannelProfile())
  }, [saved])
  // Al cerrar Configuración se guarda lo que quedaba por guardar.
  useEffect(
    () => () => {
      if (pending.current) {
        clearTimeout(pending.current.timer)
        pending.current.run()
      }
    },
    [businessId],
  )

  if (!sells) return null

  const update = (next: ChannelProfile) => {
    edited.current = true
    setDraft(next)
    setStatus("saving")
    if (pending.current) clearTimeout(pending.current.timer)
    const run = () => {
      pending.current = null
      void saveChannelProfile(businessId, next).then((ok) => {
        setStatus(ok ? "saved" : "idle")
        if (!ok) toast({ title: t("pdf_branding_error"), variant: "destructive" })
      })
    }
    pending.current = { run, timer: setTimeout(run, 700) }
  }
  const setRule = (id: string, patch: Partial<ChannelRule>) =>
    update({ ...draft, channels: draft.channels.map((c) => (c.id === id ? { ...c, ...patch } : c)) })

  const tables = attendsTables(draft)
  const today = toIsoDate(new Date())
  const categories = tax?.chargesTax ? tax.categories : []
  const defaultCategory = categories.find((c) => c.id === tax?.defaultCategoryId)
  const onlyOne = draft.channels.filter((c) => c.enabled).length === 1

  return (
    <Card className="rounded-none border-0 border-b border-border bg-transparent pb-2 shadow-none last:border-b-0">
      <CardHeader data-tour="settings-channels" className="px-0 pt-2">
        <CardTitle className="flex items-center gap-1.5">
          {t("channels_title")}
          <InfoHint about={t("channels_title")}>{t("channels_help")}</InfoHint>
        </CardTitle>
        <CardDescription>{isMember ? t("pdf_branding_member_note") : t("channels_desc")}</CardDescription>
      </CardHeader>
      {!isMember && (
        <CardContent data-testid="channel-settings" className="space-y-5 px-0">
          <div className="space-y-2">
            <div className="flex items-center gap-1.5">
              <p className="text-sm font-medium">{t("channels_tables_question")}</p>
              <InfoHint about={t("channels_tables_question")}>{t("channels_tables_help")}</InfoHint>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:max-w-xs">
              {[true, false].map((on) => (
                <Button key={String(on)} type="button" variant={tables === on ? "selected" : "outline"} aria-pressed={tables === on} onClick={() => update(withTables(draft, on))}>
                  {t(on ? "tax_yes" : "tax_no")}
                </Button>
              ))}
            </div>
          </div>

          {pos && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5">
                <p className="text-sm font-medium">{t("channels_bookings_question")}</p>
                <InfoHint about={t("channels_bookings_question")}>{t("channels_bookings_help")}</InfoHint>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:max-w-xs">
                {[true, false].map((on) => (
                  <Button key={String(on)} type="button" variant={(draft.bookings !== false) === on ? "selected" : "outline"} aria-pressed={(draft.bookings !== false) === on} onClick={() => update({ channels: draft.channels, ...(on ? {} : { bookings: false as const }) })}>
                    {t(on ? "tax_yes" : "tax_no")}
                  </Button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-3">
            {draft.channels.map((c) => (
              <ChannelRow
                key={c.id}
                rule={c}
                categories={categories}
                defaultCategory={defaultCategory}
                today={today}
                lockedOn={c.enabled && onlyOne}
                taxPercent={defaultCategory ? percentAt(defaultCategory, today) : 0}
                onChange={(patch) => setRule(c.id, patch)}
                onRemove={isOwnChannel(c.id) && !(c.enabled && onlyOne) ? () => update({ ...draft, channels: draft.channels.filter((x) => x.id !== c.id) }) : undefined}
              />
            ))}
            {draft.channels.filter((c) => isOwnChannel(c.id)).length < MAX_OWN_CHANNELS && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => update({ ...draft, channels: [...draft.channels, { id: `own_${uuidv4()}`, name: "", enabled: true, pricePercent: 0 }] })}
              >
                <Plus className="h-4 w-4" />
                {t("channels_add")}
              </Button>
            )}
          </div>
          <p className="min-h-4 text-xs text-muted-foreground" aria-live="polite">
            {status === "saving" ? t("pdf_branding_saving") : status === "saved" ? t("tax_saved") : ""}
          </p>
        </CardContent>
      )}
    </Card>
  )
}

function ChannelRow({
  rule,
  categories,
  defaultCategory,
  today,
  taxPercent,
  lockedOn,
  onChange,
  onRemove,
}: {
  rule: ChannelRule
  categories: TaxCategory[]
  defaultCategory?: TaxCategory
  today: string
  taxPercent: number
  /** El único canal encendido no se puede apagar. */
  lockedOn: boolean
  onChange: (patch: Partial<ChannelRule>) => void
  onRemove?: () => void
}) {
  const { t } = useLanguage()
  const own = isOwnChannel(rule.id)
  const name = channelLabel(rule.id, t as (k: string) => string, { channels: [rule] })
  const commission = rule.commissionPercent ?? 0
  const price = channelPrice(200, rule, getCurrentCurrencyCode())
  // El impuesto del canal, si tiene el suyo; si no, el predeterminado del negocio.
  const ownTax = categories.find((c) => c.id === rule.taxCategoryId)
  const rate = ownTax ? percentAt(ownTax, today) : taxPercent
  const base = rule.commissionBase === "net" ? price / (1 + rate / 100) : price
  const fixed = rule.commissionFixed ?? 0
  const packaging = rule.packagingCost ?? 0
  const fee = channelFee(price, base, rule)
  const left = price - fee - packaging
  // Cubrir la comisión con el precio solo se propone cuando todo es porcentaje.
  const cover = fixed ? 0 : coverCommissionPercent(commission, rule.commissionBase === "net" ? 0 : rate)
  const [more, setMore] = useState(fixed > 0 || packaging > 0 || rule.commissionBase === "net")

  return (
    <div className="space-y-3 rounded-lg border border-border p-3" data-channel={rule.id}>
      <div className="flex items-center gap-2">
        {own ? (
          <Input
            value={rule.name ?? ""}
            maxLength={30}
            placeholder={t("channels_name_placeholder")}
            aria-label={t("channels_name_label")}
            className="min-w-0 flex-1"
            onChange={(e) => onChange({ name: e.target.value })}
          />
        ) : (
          <p className="min-w-0 flex-1 text-sm font-medium">{name}</p>
        )}
        {onRemove && (
          <Button type="button" variant="ghost" size="icon" className="shrink-0 text-muted-foreground hover:text-destructive" aria-label={t("channels_remove").replace("{name}", name)} onClick={onRemove}>
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
        <Switch checked={rule.enabled} disabled={lockedOn} aria-label={name} onCheckedChange={(enabled) => onChange({ enabled })} />
      </div>

      {rule.enabled && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor={`channel-price-${rule.id}`} className="text-xs text-muted-foreground">
                {t("channels_price_label")}
              </Label>
              <NumericInput id={`channel-price-${rule.id}`} value={rule.pricePercent} max={200} placeholder="0" onChange={(pricePercent) => onChange({ pricePercent })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor={`channel-fee-${rule.id}`} className="text-xs text-muted-foreground">
                {t("channels_commission_label")}
              </Label>
              <NumericInput
                id={`channel-fee-${rule.id}`}
                value={rule.commissionPercent ?? ""}
                max={90}
                placeholder={t("channels_commission_placeholder")}
                onValueChange={(v) => onChange({ commissionPercent: v === "" ? undefined : Math.min(Number(v) || 0, 90) })}
              />
            </div>
          </div>
          {categories.length > 1 && (
            <div className="space-y-1">
              <Label htmlFor={`channel-tax-${rule.id}`} className="text-xs text-muted-foreground">
                {t("channels_tax_label")}
              </Label>
              <Select value={ownTax ? ownTax.id : DEFAULT_TAX} onValueChange={(v) => onChange({ taxCategoryId: v === DEFAULT_TAX ? undefined : v })}>
                <SelectTrigger id={`channel-tax-${rule.id}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={DEFAULT_TAX}>{t("channels_tax_default")}</SelectItem>
                  {categories
                    .filter((c) => c.id !== defaultCategory?.id)
                    .map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {`${c.name} · ${percentAt(c, today)} %`}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {more ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor={`channel-fixed-${rule.id}`} className="text-xs text-muted-foreground">{t("channels_fixed_label")}</Label>
                <NumericInput id={`channel-fixed-${rule.id}`} value={rule.commissionFixed ?? ""} placeholder="0" onValueChange={(v) => onChange({ commissionFixed: Number(v) || undefined })} />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-1">
                  <Label htmlFor={`channel-pack-${rule.id}`} className="text-xs text-muted-foreground">{t("channels_packaging_label")}</Label>
                  <InfoHint about={t("channels_packaging_label")}>{t("channels_more_help")}</InfoHint>
                </div>
                <NumericInput id={`channel-pack-${rule.id}`} value={rule.packagingCost ?? ""} placeholder="0" onValueChange={(v) => onChange({ packagingCost: Number(v) || undefined })} />
              </div>
              {commission > 0 && (
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor={`channel-base-${rule.id}`} className="text-xs text-muted-foreground">{t("channels_base_label")}</Label>
                  <Select value={rule.commissionBase ?? "total"} onValueChange={(v) => onChange({ commissionBase: v === "net" ? "net" : undefined })}>
                    <SelectTrigger id={`channel-base-${rule.id}`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="total">{t("channels_base_total")}</SelectItem>
                      <SelectItem value="net">{t("channels_base_net")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
          ) : (
            <Button type="button" variant="ghost" size="sm" className="gap-1.5 px-0 text-muted-foreground" onClick={() => setMore(true)}>
              <Plus className="h-4 w-4" />
              {t("channels_more")}
            </Button>
          )}
          {(rule.pricePercent > 0 || commission > 0 || fixed > 0 || packaging > 0) && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <span className="tabular-nums">
                {t("channels_example").replace("{base}", formatCurrency(200)).replace("{price}", formatCurrency(price)).replace("{left}", formatCurrency(left))}
              </span>
              <CalcHelp
                title={t("channels_calc_title")}
                steps={[
                  { label: t("channels_calc_price"), formula: `${formatCurrency(200)} × (1 + ${rule.pricePercent} %) = ${formatCurrency(price)}`, note: t("channels_calc_round") },
                  { label: t("channels_calc_fee"), formula: `${formatCurrency(base)} × ${commission} %${fixed ? ` + ${formatCurrency(fixed)}` : ""} = ${formatCurrency(fee)}` },
                  ...(packaging ? [{ label: t("chprice_calc_packaging"), formula: formatCurrency(packaging) }] : []),
                  { label: t("channels_calc_left"), formula: `${formatCurrency(price)} − ${formatCurrency(fee)}${packaging ? ` − ${formatCurrency(packaging)}` : ""} = ${formatCurrency(left)}`, note: t("channels_calc_left_note") },
                ]}
              />
              {cover > 0 && cover <= 200 && rule.pricePercent < cover && (
                <Button type="button" variant="outline" size="sm" className="h-auto min-h-9 whitespace-normal" onClick={() => onChange({ pricePercent: cover })}>
                  {t("channels_cover").replace("{percent}", String(cover))}
                </Button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
