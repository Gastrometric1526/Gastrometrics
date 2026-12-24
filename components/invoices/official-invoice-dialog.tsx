"use client"

/** Factura oficial (docs/449): la persona la emite en su sistema autorizado y guarda aquí su número. */
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { DateField } from "@/components/ui/date-field"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useLanguage } from "@/contexts/language-context"
import { toIsoDate } from "@/lib/date-format"
import { fiscalAdapter, prepareExternalReference } from "@/lib/fiscal-adapter"
import type { Invoice, InvoiceFiscal, InvoiceFiscalStatus } from "@/types/invoice"

export const FISCAL_STATUS_LABEL = {
  none: "fiscal_status_none",
  pending: "fiscal_status_pending",
  issued: "fiscal_status_issued",
  validated: "fiscal_status_validated",
  rejected: "fiscal_status_rejected",
} as const

export function OfficialInvoiceDialog({ invoice, country, saving, onClose, onConfirm }: {
  invoice: Invoice; country?: string; saving: boolean; onClose: () => void; onConfirm: (fiscal: InvoiceFiscal) => void
}) {
  const { t } = useLanguage()
  const adapter = fiscalAdapter(country)
  const c = adapter.market
  const [status, setStatus] = useState<InvoiceFiscalStatus>(invoice.fiscal?.status ?? "pending")
  const [reference, setReference] = useState(invoice.fiscal?.reference ?? "")
  const [date, setDate] = useState(invoice.fiscal?.date ?? toIsoDate(new Date()))
  const statuses = [...adapter.statuses]
  if (invoice.fiscal?.status && !statuses.includes(invoice.fiscal.status)) statuses.push(invoice.fiscal.status)
  const emitted = status === "issued" || status === "validated"
  const missing = emitted && !reference.trim()
  const prepared = prepareExternalReference(country, { status, reference, date }, invoice.fiscal)
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-md grid-cols-[minmax(0,1fr)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("fiscal_official")}</DialogTitle>
          <DialogDescription>{t("fiscal_official_desc")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <p className="text-sm font-medium">{t("fiscal_status")}</p>
            <p className="text-xs text-muted-foreground">{t("fiscal_manual_status")}</p>
            <div className="flex flex-wrap gap-1.5">
              {statuses.map((s) => (
                <Button key={s} type="button" size="sm" variant={status === s ? "selected" : "outline"} aria-pressed={status === s} onClick={() => setStatus(s)}>
                  {t(FISCAL_STATUS_LABEL[s])}
                </Button>
              ))}
            </div>
          </div>
          {emitted && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="official-ref">{t("fiscal_reference")}{c ? ` (${c.reference})` : ""}</Label>
                <Input id="official-ref" value={reference} maxLength={120} onChange={(e) => setReference(e.target.value)} />
                {missing && <p className="text-sm text-muted-foreground">{t("fiscal_reference_missing")}</p>}
              </div>
              <div className="space-y-1.5">
                <Label>{t("facturas_field_issue_date")}</Label>
                <DateField value={date} onChange={setDate} />
              </div>
            </>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{t("common_back")}</Button>
          <Button disabled={!prepared || saving} onClick={() => { if (prepared) onConfirm(prepared) }}>{t("facturas_save_button")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
