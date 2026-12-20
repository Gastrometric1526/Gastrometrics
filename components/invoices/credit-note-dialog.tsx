"use client"

/** Nota de crédito de una factura (docs/449): completa o por líneas. */
import { useState } from "react"
import { v4 as uuidv4 } from "uuid"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { NumericInput } from "@/components/ui/numeric-input"
import { CalcHelp } from "@/components/calc-help"
import { useLanguage } from "@/contexts/language-context"
import { formatCurrency } from "@/lib/currency"
import { toIsoDate } from "@/lib/date-format"
import { buildCreditNote, creditableQuantities, nextCreditNumber } from "@/lib/invoice-credit"
import type { Invoice } from "@/types/invoice"

export function CreditNoteDialog({ invoice, invoices, saving, onClose, onConfirm }: {
  invoice: Invoice; invoices: Invoice[]; saving: boolean; onClose: () => void; onConfirm: (credit: Invoice) => void
}) {
  const { t } = useLanguage()
  const left = creditableQuantities(invoice, invoices)
  const [quantities, setQuantities] = useState<Record<string, number>>(left)
  const [reason, setReason] = useState("")
  const build = () =>
    buildCreditNote(invoice, quantities, invoices, { id: uuidv4(), number: nextCreditNumber(invoices), issueDate: toIsoDate(new Date()), reason, now: new Date().toISOString(), newId: uuidv4 })
  const preview = build()
  const open = invoice.items.filter((i) => left[i.id] > 0)
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-lg grid-cols-[minmax(0,1fr)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("credit_title")}</DialogTitle>
          <DialogDescription>{t("credit_desc").replace("{n}", invoice.number)}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Button type="button" size="sm" variant="outline" onClick={() => setQuantities(left)}>{t("credit_all")}</Button>
          <ul className="space-y-2">
            {open.map((item) => (
              <li key={item.id} className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-medium">{item.description}</p>
                  <p className="text-xs text-muted-foreground">{formatCurrency(item.unitPrice)} · {t("credit_left").replace("{n}", String(left[item.id]))}</p>
                </div>
                <NumericInput
                  className="w-24"
                  value={quantities[item.id] || ""}
                  placeholder="0"
                  max={left[item.id]}
                  decimalPlaces={2}
                  aria-label={`${t("ficha_tecnica_col_quantity")}: ${item.description}`}
                  onChange={(v) => setQuantities({ ...quantities, [item.id]: Math.min(v, left[item.id]) })}
                />
              </li>
            ))}
          </ul>
          <div className="space-y-1.5">
            <Label htmlFor="credit-reason">{t("credit_reason")}</Label>
            <Input id="credit-reason" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
          </div>
          {preview && (
            <div className="flex items-center justify-between border-t border-hairline pt-3 font-semibold">
              <span className="inline-flex items-center">
                {t("facturas_total_label")}
                <CalcHelp
                  title={t("credit_title")}
                  steps={[
                    ...preview.items.map((i) => ({ label: i.description, formula: `${i.quantity} × ${formatCurrency(i.unitPrice)} = ${formatCurrency(i.amount)}` })),
                    ...(preview.discount ? [{ label: t("ventas_discount_label"), formula: `− ${formatCurrency(preview.discount)}` }] : []),
                    ...(preview.taxAmount ? [{ label: t("tax_label"), formula: formatCurrency(preview.taxAmount) }] : []),
                    { label: t("facturas_total_label"), formula: formatCurrency(preview.total) },
                  ]}
                />
              </span>
              <span className="tabular-nums">− {formatCurrency(preview.total)}</span>
            </div>
          )}
          <p className="text-xs text-muted-foreground">{t("credit_refund_note")}</p>
        </div>
        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
          <Button variant="outline" onClick={onClose}>{t("common_back")}</Button>
          <Button disabled={!preview || saving} onClick={() => preview && onConfirm(preview)} className="tabular-nums">
            {t("credit_save").replace("{n}", formatCurrency(preview?.total ?? 0))}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
