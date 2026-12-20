"use client"

/**
 * Configuración → Regional → «Impuestos y facturas» (docs/435): si el negocio cobra impuesto,
 * si sus precios ya lo incluyen y sus tasas por categoría. Se guarda solo. Cambiar una tasa vale
 * desde hoy; lo vendido antes conserva la suya. Es configuración, no cumplimiento fiscal.
 */

import { useEffect, useRef, useState } from "react"
import { v4 as uuidv4 } from "uuid"
import { CalendarClock, ChevronDown, Plus, Trash2 } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { DateField } from "@/components/ui/date-field"
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { NumericInput } from "@/components/ui/numeric-input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { InfoHint } from "@/components/info-hint"
import { FiscalCountryCard } from "@/components/fiscal-country-card"
import { useToast } from "@/hooks/use-toast"
import { useAuth } from "@/contexts/auth-context"
import { useLanguage } from "@/contexts/language-context"
import { useActiveMembership } from "@/lib/plan-access"
import { getClassificationLabel } from "@/lib/classification-labels"
import { SUBRECIPE_CLASSIFICATION, classifications } from "@/types/recipe"
import { formatDate, toIsoDate } from "@/lib/date-format"
import { COUNTRIES } from "@/lib/types/user"
import { percentAt, withRateFrom, type TaxCategory, type TaxProfile } from "@/lib/tax"
import { hasTaxSuggestion, suggestedTaxProfile, type TaxCategoryKind } from "@/lib/tax-countries"
import { saveTaxProfile, useTaxProfile } from "@/lib/storage/tax-profile"
import type { TranslationKey } from "@/lib/i18n/translations"

const COUNTRY_CODES = [...COUNTRIES.map((c) => c.code), "SE", "DE"]
const DISH_CLASSIFICATIONS = classifications.filter((c) => c !== SUBRECIPE_CLASSIFICATION)

export function TaxProfileSettings({ businessId }: { businessId?: string | null }) {
  const { t, language } = useLanguage()
  const { toast } = useToast()
  const { userProfile } = useAuth()
  const { active: isMember } = useActiveMembership()
  const saved = useTaxProfile(businessId)
  const [draft, setDraft] = useState<TaxProfile | null>(saved)
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle")
  const pending = useRef<{ timer: ReturnType<typeof setTimeout>; run: () => void } | null>(null)
  const edited = useRef(false)
  const today = toIsoDate(new Date())

  useEffect(() => {
    // Lo que la persona está escribiendo no se reemplaza con lo recién guardado.
    if (!edited.current) setDraft(saved)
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

  const update = (next: TaxProfile) => {
    edited.current = true
    setDraft(next)
    setStatus("saving")
    if (pending.current) clearTimeout(pending.current.timer)
    const run = () => {
      pending.current = null
      void saveTaxProfile(businessId, next).then((ok) => {
        setStatus(ok ? "saved" : "idle")
        if (!ok) toast({ title: t("pdf_branding_error"), variant: "destructive" })
      })
    }
    pending.current = { run, timer: setTimeout(run, 700) }
  }

  const countryName = (code: string) => {
    try {
      return new Intl.DisplayNames([language], { type: "region" }).of(code) ?? code
    } catch {
      return code
    }
  }
  const kindName = (kind: TaxCategoryKind) => t(`tax_cat_${kind}` as TranslationKey)
  const country = draft?.country ?? (userProfile?.nationality || "HN")
  const suggest = (code: string | undefined) => suggestedTaxProfile(code, kindName, today)

  const choice = (on: boolean, label: string, onClick: () => void) => (
    <Button type="button" variant={on ? "selected" : "outline"} aria-pressed={on} className="h-auto min-h-10 whitespace-normal" onClick={onClick}>
      {label}
    </Button>
  )

  return (
    <Card data-tour="settings-taxes" className="rounded-none border-0 border-b border-border bg-transparent pb-2 shadow-none last:border-b-0">
      <CardHeader className="px-0 pt-2">
        <CardTitle className="flex items-center gap-1.5">
          {t("tax_settings_title")}
          <InfoHint about={t("tax_settings_title")}>{t("tax_settings_help")}</InfoHint>
        </CardTitle>
        <CardDescription>{isMember ? t("pdf_branding_member_note") : t("tax_settings_desc")}</CardDescription>
      </CardHeader>
      {!isMember && (
        <CardContent className="space-y-5 px-0">
          <div className="space-y-2">
            <p className="text-sm font-medium">{t("tax_charges_question")}</p>
            <div className="grid grid-cols-2 gap-2 sm:max-w-xs">
              {choice(draft?.chargesTax === true, t("tax_yes"), () => update(draft?.categories.length ? { ...draft, chargesTax: true } : suggest(country)))}
              {choice(draft?.chargesTax === false, t("tax_no"), () => update({ ...(draft ?? suggest(country)), chargesTax: false }))}
            </div>
          </div>

          {draft?.chargesTax && (
            <>
              <div className="space-y-2">
                <Label htmlFor="tax-country">{t("settings_country")}</Label>
                <Select value={country} onValueChange={(code) => update({ ...draft, country: code })}>
                  <SelectTrigger id="tax-country">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    {COUNTRY_CODES.map((code) => (
                      <SelectItem key={code} value={code}>
                        {countryName(code)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {hasTaxSuggestion(country) ? (
                  <Button type="button" variant="outline" size="sm" className="h-auto min-h-9 whitespace-normal" onClick={() => update(suggest(country))}>
                    {t("tax_use_suggested").replace("{country}", country ? countryName(country) : "")}
                  </Button>
                ) : (
                  <p className="text-xs text-muted-foreground">{t("tax_no_suggestion")}</p>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-sm font-medium">{t("tax_prices_question")}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {choice(draft.pricesIncludeTax, t("tax_prices_included"), () => update({ ...draft, pricesIncludeTax: true }))}
                  {choice(!draft.pricesIncludeTax, t("tax_prices_added"), () => update({ ...draft, pricesIncludeTax: false }))}
                </div>
              </div>

              {/* Impuesto de las compras (docs/439): al costo entra solo lo que no se recupera. */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5">
                  <p className="text-sm font-medium">{t("tax_purchases_question")}</p>
                  <InfoHint about={t("tax_purchases_question")}>{t("tax_purchases_help")}</InfoHint>
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  {choice(draft.purchaseRecoverable === "all", t("tax_purchases_all"), () => update({ ...draft, purchaseRecoverable: "all" }))}
                  {choice(draft.purchaseRecoverable === "none", t("tax_purchases_none"), () => update({ ...draft, purchaseRecoverable: "none" }))}
                  {choice(draft.purchaseRecoverable === "part", t("tax_purchases_part"), () =>
                    update({ ...draft, purchaseRecoverable: "part", purchaseRecoverablePercent: draft.purchaseRecoverablePercent ?? 50 }),
                  )}
                </div>
                {draft.purchaseRecoverable === "part" && (
                  <div className="space-y-1">
                    <Label htmlFor="tax-recoverable">{t("tax_purchases_percent")}</Label>
                    <NumericInput
                      id="tax-recoverable"
                      className="w-24"
                      value={draft.purchaseRecoverablePercent ?? 0}
                      max={100}
                      onChange={(v) => update({ ...draft, purchaseRecoverablePercent: v })}
                    />
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <div className="flex items-center gap-1.5">
                  <p className="text-sm font-medium">{t("tax_rates_title")}</p>
                  <InfoHint about={t("tax_rates_title")}>{t("tax_rates_help")}</InfoHint>
                </div>
                {draft.categories.map((c) => (
                  <CategoryRow
                    key={c.id}
                    category={c}
                    today={today}
                    isDefault={c.id === draft.defaultCategoryId}
                    onDefault={() => update({ ...draft, defaultCategoryId: c.id })}
                    onChange={(next) => update({ ...draft, categories: draft.categories.map((x) => (x.id === c.id ? next : x)) })}
                    onClassifications={(list) =>
                      // Una clasificación va en una sola categoría.
                      update({
                        ...draft,
                        categories: draft.categories.map((x) => ({
                          ...x,
                          classifications: x.id === c.id ? list : x.classifications?.filter((k) => !list.includes(k)),
                        })),
                      })
                    }
                    onRemove={
                      c.id === draft.defaultCategoryId
                        ? undefined
                        : () => update({ ...draft, categories: draft.categories.filter((x) => x.id !== c.id) })
                    }
                  />
                ))}
                {draft.categories.length < 12 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    onClick={() => update({ ...draft, categories: [...draft.categories, { id: uuidv4(), name: "", rates: [{ percent: 0, from: today }] }] })}
                  >
                    <Plus className="h-4 w-4" />
                    {t("tax_add_category")}
                  </Button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">{t("tax_confirm_accountant")}</p>
            </>
          )}
          {draft && <FiscalCountryCard country={country} chargesTax={draft.chargesTax} businessId={businessId} />}
          <p className="min-h-4 text-xs text-muted-foreground" aria-live="polite">
            {status === "saving" ? t("pdf_branding_saving") : status === "saved" ? t("tax_saved") : ""}
          </p>
        </CardContent>
      )}
    </Card>
  )
}

function CategoryRow({
  category,
  today,
  isDefault,
  onDefault,
  onChange,
  onClassifications,
  onRemove,
}: {
  category: TaxCategory
  today: string
  isDefault: boolean
  onDefault: () => void
  onChange: (next: TaxCategory) => void
  onClassifications: (list: string[]) => void
  onRemove?: () => void
}) {
  const { t, language } = useLanguage()
  const [scheduling, setScheduling] = useState(false)
  const [nextPercent, setNextPercent] = useState(0)
  const [nextFrom, setNextFrom] = useState("")
  const used = category.classifications ?? []
  const scheduled = category.rates.filter((r) => r.from > today)

  return (
    <div className="space-y-3 rounded-lg border border-border p-3" data-tax-category={category.id}>
      <div className="flex flex-wrap items-end gap-2 sm:flex-nowrap">
        <div className="min-w-0 basis-full space-y-1 sm:flex-1 sm:basis-0">
          <Label htmlFor={`tax-name-${category.id}`} className="text-xs text-muted-foreground">
            {t("tax_category_label")}
          </Label>
          <Input id={`tax-name-${category.id}`} value={category.name} maxLength={40} onChange={(e) => onChange({ ...category, name: e.target.value })} />
        </div>
        <div className="w-20 space-y-1">
          <Label htmlFor={`tax-rate-${category.id}`} className="text-xs text-muted-foreground">
            {t("tax_rate_label")}
          </Label>
          <NumericInput
            id={`tax-rate-${category.id}`}
            value={percentAt(category, today)}
            decimalPlaces={2}
            placeholder="0"
            onChange={(v) => onChange(withRateFrom(category, v, today))}
          />
        </div>
        {onRemove && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="shrink-0 text-muted-foreground hover:text-destructive"
            aria-label={t("tax_remove_category")}
            onClick={onRemove}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {isDefault ? (
          <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">{t("tax_default_badge")}</span>
        ) : (
          <>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline" size="sm" className="gap-1.5">
                  {used.length ? t("tax_applies_n").replace("{n}", String(used.length)) : t("tax_applies_none")}
                  <ChevronDown className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="max-h-72 w-72 max-w-[calc(100vw-2rem)] overflow-y-auto">
                {DISH_CLASSIFICATIONS.map((c) => (
                  <DropdownMenuCheckboxItem
                    key={c}
                    checked={used.includes(c)}
                    onSelect={(e) => e.preventDefault()}
                    onCheckedChange={(on) => onClassifications(on ? [...used, c] : used.filter((x) => x !== c))}
                  >
                    {getClassificationLabel(c, language)}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <Button type="button" variant="ghost" size="sm" onClick={onDefault}>
              {t("tax_make_default")}
            </Button>
          </>
        )}
        <Button type="button" variant="ghost" size="sm" className="gap-1.5" aria-expanded={scheduling} onClick={() => setScheduling(!scheduling)}>
          <CalendarClock className="h-4 w-4" />
          {t("tax_schedule")}
        </Button>
      </div>

      {scheduled.map((r) => (
        <p key={r.from} className="flex items-center justify-between gap-2 text-sm">
          <span>{t("tax_scheduled").replace("{date}", formatDate(r.from)).replace("{percent}", String(r.percent))}</span>
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange({ ...category, rates: category.rates.filter((x) => x !== r) })}>
            {t("tax_scheduled_remove")}
          </Button>
        </p>
      ))}

      {scheduling && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-20 space-y-1">
            <p className="text-xs font-medium text-muted-foreground">{t("tax_rate_label")}</p>
            <NumericInput value={nextPercent} decimalPlaces={2} onChange={setNextPercent} aria-label={t("tax_rate_label")} />
          </div>
          <div className="min-w-36 flex-1 space-y-1">
            <p className="text-xs font-medium text-muted-foreground">{t("tax_from_label")}</p>
            <DateField value={nextFrom} min={today} onChange={setNextFrom} />
          </div>
          <Button
            type="button"
            size="sm"
            className="h-10"
            disabled={!nextFrom}
            onClick={() => {
              onChange(withRateFrom(category, nextPercent, nextFrom))
              setScheduling(false)
              setNextFrom("")
            }}
          >
            {t("tax_schedule_add")}
          </Button>
        </div>
      )}
    </div>
  )
}
