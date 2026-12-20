"use client"

/**
 * Forma de pago de un cobro (docs/445): una sola, o el total repartido en varias. La usan el
 * cobro de una mesa, los anticipos y la entrega de un encargo.
 */
import { flushSync } from "react-dom"
import { Split } from "lucide-react"
import { Button } from "@/components/ui/button"
import { NumericInput } from "@/components/ui/numeric-input"
import { formatCurrency } from "@/lib/currency"
import { useLanguage } from "@/contexts/language-context"
import { PAYMENT_METHODS } from "@/lib/manual-sales"
import { paymentsFrom, type PaymentChoice } from "@/lib/ticket-payments"

export function PaymentFields({ value, onChange, total, allowSplit = true, creditAllowed = false }: {
  value: PaymentChoice
  onChange: (next: PaymentChoice) => void
  total: number
  allowSplit?: boolean
  /** Lo que falte puede quedar por cobrar (entrega de un encargo). */
  creditAllowed?: boolean
}) {
  const { t } = useLanguage()
  const { missing } = paymentsFrom(value, total)
  const label = (m: string) => t(`ventas_payment_${m}` as "ventas_payment_cash")
  return (
    <div className="space-y-1.5">
      <div className="flex min-h-9 items-center justify-between gap-2">
        <p className="text-sm font-medium">{t("ventas_payment_label")}</p>
        {allowSplit && (
          <Button type="button" size="sm" variant="ghost" aria-pressed={value.split} onClick={() => onChange({ ...value, split: !value.split, amounts: value.split ? {} : { [value.method]: total } })}>
            <Split className="h-4 w-4" />
            {t(value.split ? "pay_split_off" : "pay_split_on")}
          </Button>
        )}
      </div>
      {value.split ? (
        <div className="space-y-2">
          {PAYMENT_METHODS.map((m) => (
            <label key={m} className="flex items-center gap-3">
              <span className="w-28 shrink-0 text-sm">{label(m)}</span>
              <NumericInput
                value={value.amounts[m] || ""}
                placeholder="0"
                // Al tocar un campo vacío se completa con lo que falta: casi siempre es eso.
                // Queda seleccionado para que escribir encima lo reemplace y no lo alargue (docs/446).
                onFocus={(e) => {
                  const input = e.currentTarget
                  // En el mismo instante (flushSync): si se completaba un momento después, escribir
                  // muy rápido pegaba las cifras, «500500» (docs/451).
                  if (!value.amounts[m] && missing > 0) flushSync(() => onChange({ ...value, amounts: { ...value.amounts, [m]: missing } }))
                  input.select()
                  requestAnimationFrame(() => input.select())
                }}
                onChange={(v) => onChange({ ...value, amounts: { ...value.amounts, [m]: v } })}
              />
            </label>
          ))}
          {missing !== 0 && (
            <p role="status" className={missing > 0 && creditAllowed ? "text-sm text-muted-foreground" : "text-sm text-warning"}>
              {t(missing < 0 ? "pay_split_over" : creditAllowed ? "pay_split_credit" : "pay_split_missing").replace("{n}", formatCurrency(Math.abs(missing)))}
            </p>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {PAYMENT_METHODS.map((m) => (
            <Button type="button" key={m} variant={value.method === m ? "selected" : "outline"} aria-pressed={value.method === m} className="h-12" onClick={() => onChange({ ...value, method: m })}>
              {label(m)}
            </Button>
          ))}
        </div>
      )}
    </div>
  )
}
