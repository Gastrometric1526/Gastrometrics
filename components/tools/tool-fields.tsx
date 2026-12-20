"use client"

/** Piezas de las herramientas gratis y de la calculadora pública (docs/178, docs/452). */

import { useCallback, useRef, useState } from "react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useLanguage } from "@/contexts/language-context"
import { trackEvent } from "@/lib/analytics/track-event"
import { CURRENCY_OPTIONS } from "@/lib/currency"
import { toolCurrencyFor } from "@/lib/free-tools"
import { unitAbbreviations } from "@/types/ingredient"

export const toNumber = (s: string) => {
  const n = parseFloat(s.replace(",", "."))
  return Number.isFinite(n) ? n : 0
}

export function NumberField({ id, label, help, value, onChange }: { id: string; label: string; help?: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type="number" inputMode="decimal" min="0" step="any" value={value} onChange={(e) => onChange(e.target.value)} />
      {help && <p className="text-xs text-muted-foreground">{help}</p>}
    </div>
  )
}

export function CurrencyField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useLanguage()
  return (
    <div className="space-y-1.5">
      <Label>{t("calc_currency_label")}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label={t("calc_currency_label")}>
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
  )
}

export function UnitField({ label, value, units, onChange, hideLabel = false }: { label: string; value: string; units: readonly string[]; onChange: (v: string) => void; hideLabel?: boolean }) {
  return (
    <div className="space-y-1.5">
      {!hideLabel && <Label>{label}</Label>}
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {units.map((u) => (
            <SelectItem key={u} value={u}>
              {unitAbbreviations[u] ?? u}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

/** Moneda de la herramienta: la del idioma hasta que la persona elige otra. */
export function useToolCurrency() {
  const { language } = useLanguage()
  const [chosen, setChosen] = useState<string | null>(null)
  const currency = chosen ?? toolCurrencyFor(language)
  const symbol = CURRENCY_OPTIONS.find((c) => c.code === currency)?.symbol ?? ""
  const money = (n: number) => `${symbol} ${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  return { currency, setCurrency: setChosen, symbol, money }
}

/** Anota una sola vez por visita a la página que la herramienta (o la demostración) se usó. */
export function useUsedOnce(event: "tool_used" | "demo_used") {
  const sent = useRef(false)
  return useCallback(() => {
    if (sent.current) return
    sent.current = true
    trackEvent(event)
  }, [event])
}
