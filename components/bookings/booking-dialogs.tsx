"use client"

/** Ventanas de dinero de un encargo (docs/445): registrar un pago, entregar y cancelar. */
import { useEffect, useState } from "react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { NumericInput } from "@/components/ui/numeric-input"
import { PaymentFields } from "@/components/pos/payment-fields"
import { useLanguage } from "@/contexts/language-context"
import { formatCurrency } from "@/lib/currency"
import { ONE_PAYMENT, paymentsFrom, type PaymentChoice } from "@/lib/ticket-payments"
import type { PaymentMethod } from "@/types/sales-import"

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

function Frame({ title, desc, onClose, children, action, disabled, onConfirm, destructive }: {
  title: string; desc: string; onClose: () => void; children: React.ReactNode; action: string; disabled: boolean; onConfirm: () => void; destructive?: boolean
}) {
  const { t } = useLanguage()
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-md grid-cols-[minmax(0,1fr)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{desc}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">{children}</div>
        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
          <Button variant="outline" onClick={onClose}>{t("common_back")}</Button>
          <Button variant={destructive ? "destructive" : "default"} disabled={disabled} onClick={onConfirm} className="tabular-nums">{action}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

const Line = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => (
  <div className={`flex items-baseline justify-between gap-3 ${strong ? "font-semibold" : "text-sm"}`}>
    <span className={strong ? "" : "text-muted-foreground"}>{label}</span>
    <span className={`tabular-nums ${strong ? "text-xl font-bold" : ""}`}>{value}</span>
  </div>
)

/** Anticipo (antes de entregar) o cobro de lo que quedó pendiente (después). */
export function BookingPaymentDialog({ label, balance, collection, saving, onClose, onConfirm }: {
  label: string; balance: number; collection: boolean; saving: boolean; onClose: () => void; onConfirm: (p: { amount: number; method: PaymentMethod }) => void
}) {
  const { t } = useLanguage()
  const [amount, setAmount] = useState(collection ? balance : 0)
  const [choice, setChoice] = useState<PaymentChoice>(ONE_PAYMENT)
  return (
    <Frame title={t(collection ? "bk_collect" : "bk_deposit_add")} desc={label} onClose={onClose} action={t("bk_register").replace("{n}", formatCurrency(amount))} disabled={saving || amount <= 0 || amount > balance} onConfirm={() => onConfirm({ amount: round2(amount), method: choice.method })}>
      <Line label={t("bk_balance")} value={formatCurrency(balance)} strong />
      <div className="space-y-1.5">
        <span className="text-sm font-medium">{t("bk_amount")}</span>
        <NumericInput value={amount || ""} placeholder="0" aria-label={t("bk_amount")} onChange={setAmount} />
        <div className="flex flex-wrap gap-1.5">
          {[25, 50, 100].map((p) => {
            const value = round2((balance * p) / 100)
            return <Button key={p} type="button" size="sm" variant={amount === value ? "selected" : "outline"} aria-pressed={amount === value} onClick={() => setAmount(value)}>{t("pos_tip_percent").replace("{p}", String(p))}</Button>
          })}
        </div>
        {amount > balance && <p className="text-sm text-warning">{t("bk_deposit_over")}</p>}
      </div>
      <PaymentFields value={choice} onChange={setChoice} total={amount} allowSplit={false} />
      <p className="text-xs text-muted-foreground">{t(collection ? "bk_collect_note" : "bk_deposit_note")}</p>
    </Frame>
  )
}

/** Entregar: anota la venta completa de hoy y cobra el saldo, o lo deja por cobrar. */
export function DeliverDialog({ label, total, paid, saving, onClose, onConfirm }: {
  label: string; total: number; paid: number; saving: boolean; onClose: () => void
  onConfirm: (o: { payments: { method: PaymentMethod; amount: number }[]; tip: number }) => void
}) {
  const { t } = useLanguage()
  const [choice, setChoice] = useState<PaymentChoice>(ONE_PAYMENT)
  const [tip, setTip] = useState(0)
  const [later, setLater] = useState(false)
  const balance = round2(total - paid)
  const due = round2(Math.max(balance, 0) + (later ? 0 : tip))
  const { payments, missing } = later ? { payments: [], missing: 0 } : paymentsFrom(choice, due)
  useEffect(() => {
    if (later) setTip(0)
  }, [later])
  return (
    <Frame
      title={t("bk_deliver")}
      desc={label}
      onClose={onClose}
      disabled={saving || balance < 0 || missing < 0}
      action={due > 0 && !later ? t("bk_deliver_charge").replace("{n}", formatCurrency(round2(due - Math.max(missing, 0)))) : t("bk_deliver_confirm")}
      onConfirm={() => onConfirm({ payments, tip: later ? 0 : tip })}
    >
      <div className="space-y-1">
        <Line label={t("ventas_ticket_total")} value={formatCurrency(total)} />
        {paid > 0 && <Line label={t("bk_paid")} value={`− ${formatCurrency(paid)}`} />}
        {tip > 0 && <Line label={t("ventas_tip_label")} value={formatCurrency(tip)} />}
        <Line label={t("bk_to_charge")} value={formatCurrency(Math.max(due, 0))} strong />
      </div>
      {balance < 0 && <p className="text-sm text-warning">{t("bk_overpaid").replace("{n}", formatCurrency(-balance))}</p>}
      {balance > 0 && (
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant={later ? "outline" : "selected"} aria-pressed={!later} className="h-auto min-h-11 whitespace-normal" onClick={() => setLater(false)}>{t("bk_charge_now")}</Button>
          <Button type="button" variant={later ? "selected" : "outline"} aria-pressed={later} className="h-auto min-h-11 whitespace-normal" onClick={() => setLater(true)}>{t("bk_charge_later")}</Button>
        </div>
      )}
      {!later && (
        <>
          <label className="block space-y-1">
            <span className="text-sm font-medium">{t("ventas_tip_label")}</span>
            <NumericInput value={tip || ""} placeholder="0" onChange={setTip} />
          </label>
          {due > 0 && <PaymentFields value={choice} onChange={setChoice} total={due} creditAllowed />}
        </>
      )}
      <p className="text-xs text-muted-foreground">{t("bk_deliver_note")}</p>
    </Frame>
  )
}

export function CancelBookingDialog({ label, held, canRefund, saving, onClose, onConfirm }: {
  label: string; held: number; canRefund: boolean; saving: boolean; onClose: () => void; onConfirm: (refund: { amount: number; method: PaymentMethod } | null) => void
}) {
  const { t } = useLanguage()
  const [amount, setAmount] = useState(held)
  const [choice, setChoice] = useState<PaymentChoice>(ONE_PAYMENT)
  const kept = round2(held - amount)
  return (
    <Frame title={t("bk_cancel")} desc={label} onClose={onClose} action={t("bk_cancel")} destructive disabled={saving || amount > held || (held > 0 && !canRefund)} onConfirm={() => onConfirm(held > 0 && amount > 0 ? { amount: round2(amount), method: choice.method } : null)}>
      {held > 0 ? (
        <>
          <Line label={t("bk_paid")} value={formatCurrency(held)} strong />
          <div className="space-y-1.5">
            <span className="text-sm font-medium">{t("bk_refund_amount")}</span>
            <NumericInput value={amount || ""} placeholder="0" aria-label={t("bk_refund_amount")} onChange={setAmount} />
            {kept > 0 && <p className="text-sm text-muted-foreground">{t("bk_kept_note").replace("{n}", formatCurrency(kept))}</p>}
            {amount > held && <p className="text-sm text-warning">{t("bk_refund_over")}</p>}
          </div>
          {amount > 0 && <PaymentFields value={choice} onChange={setChoice} total={amount} allowSplit={false} />}
          {!canRefund && <p className="text-sm text-warning">{t("bk_refund_not_allowed")}</p>}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">{t("bk_cancel_plain")}</p>
      )}
    </Frame>
  )
}
