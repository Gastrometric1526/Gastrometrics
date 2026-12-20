"use client"

/**
 * Cobro de una mesa (docs/268): toda la cuenta o solo algunas sillas (cuenta dividida),
 * forma de pago, descuento y propina. Lo cobrado se suma al registro manual de ventas del
 * día; lo que no se cobró queda en la mesa.
 *
 * Para el mesero (docs/302): propina con un toque (10 %, 15 %) y, en efectivo, cuánto
 * entregó el cliente (billetes rápidos) y el vuelto.
 *
 * Desde docs/443: en pantallas grandes, las opciones de un lado y la cuenta del otro; en el
 * celular, el botón de cobrar y el total quedan siempre a la vista. Un pedido sin mesa puede
 * cobrarse antes de prepararse y seguir en Cocina.
 */

const TIP_PERCENTS = [10, 15]
/** «Mandar a cocina» al cobrar, recordado en el aparato (docs/443). */
const SEND_KEY = "gm_pos_send_on_pay"

import { useEffect, useState } from "react"
import { Wallet } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { NumericInput } from "@/components/ui/numeric-input"
import { Switch } from "@/components/ui/switch"
import { formatCurrency } from "@/lib/currency"
import { useLanguage } from "@/contexts/language-context"
import { PAYMENT_METHODS } from "@/lib/manual-sales"
import { orderTotal, pendingCount, seatsInOrder, type PosTaxOf } from "@/lib/pos"
import { buildPosReceipt, cashChange, quickCashAmounts, tipFromPercent } from "@/lib/pos-waiter"
import { cn } from "@/lib/utils"
import type { PosOrder, PosPayment } from "@/types/pos"
import type { PaymentMethod } from "@/types/sales-import"

export type CheckoutPayment = PosPayment & {
  received: number | null
  /** Lo anotado sin mandar pasa a cocina al cobrar (solo pedidos sin mesa, docs/443). */
  sendNew: boolean
}

export function CheckoutDialog({
  open,
  onOpenChange,
  order,
  saving,
  onConfirm,
  canDiscount = true,
  taxOf,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  order: PosOrder | null
  saving: boolean
  onConfirm: (pay: CheckoutPayment) => void
  /** Dar descuentos es una parte del POS que se da por persona (docs/303). */
  canDiscount?: boolean
  /** Impuesto de cada plato, si el negocio configuró su perfil (docs/435). */
  taxOf?: PosTaxOf
}) {
  const { t } = useLanguage()
  const [split, setSplit] = useState<number[] | null>(null)
  const [payment, setPayment] = useState<PaymentMethod>("cash")
  const [discount, setDiscount] = useState(0)
  const [tip, setTip] = useState(0)
  const [received, setReceived] = useState(0)
  const [sendNew, setSendNew] = useState(false)

  useEffect(() => {
    if (open) {
      setSplit(null)
      setPayment("cash")
      setDiscount(0)
      setTip(0)
      setReceived(0)
      try {
        setSendNew(localStorage.getItem(SEND_KEY) === "1")
      } catch {}
    }
  }, [open])

  if (!order) return null
  const seats = seatsInOrder(order)
  const subtotal = orderTotal(order, split)
  const disc = canDiscount ? Math.min(Math.max(discount, 0), subtotal) : 0
  // Los mismos montos del recibo y de la venta guardada.
  const { total, taxes, taxAdded } = buildPosReceipt(order, { seats: split, payment, discount: disc, tip }, new Date(), taxOf)
  const taxTotal = taxes.reduce((s, x) => s + x.amount, 0)
  const change = payment === "cash" ? cashChange(total, received) : null
  const short = payment === "cash" && received > 0 && change === null
  const unsent = order.tableId ? 0 : pendingCount(order)
  const seatName = (s: number) => (s === 0 ? t("pos_seat_table") : t("pos_seat_n").replace("{n}", String(s)))
  const toggleSeat = (s: number) => {
    const cur = split ?? []
    const next = cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s].sort((a, b) => a - b)
    setSplit(next.length ? next : null)
  }
  const chooseSend = (on: boolean) => {
    setSendNew(on)
    try {
      localStorage.setItem(SEND_KEY, on ? "1" : "0")
    } catch {}
  }
  const row = (label: string, value: string) => (
    <div className="flex justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(94dvh-max(var(--gm-top-legal,0px),var(--gm-top-preview,0px)))] sm:max-h-[calc(94dvh-max(var(--gm-top-legal,0px),var(--gm-top-preview,0px)))] max-w-md flex-col gap-0 overflow-hidden p-0 md:max-w-3xl">
        <DialogHeader className="border-b border-border px-5 py-4 pr-12">
          <DialogTitle>{t("pos_checkout_title").replace("{table}", order.tableLabel)}</DialogTitle>
          <DialogDescription className={cn(seats.length < 2 && "sr-only")}>{t("pos_checkout_desc")}</DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
            {seats.length > 1 && (
              <div className="space-y-1.5">
                <p className="text-sm font-medium">{t("pos_checkout_what")}</p>
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" variant={split === null ? "selected" : "outline"} aria-pressed={split === null} onClick={() => setSplit(null)}>
                    {t("pos_checkout_all")}
                  </Button>
                  {seats.map((s) => (
                    <Button key={s} size="sm" variant={split?.includes(s) ? "selected" : "outline"} aria-pressed={!!split?.includes(s)} className="tabular-nums" onClick={() => toggleSeat(s)}>
                      {seatName(s)} · {formatCurrency(orderTotal(order, [s]))}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <p className="text-sm font-medium">{t("ventas_payment_label")}</p>
              <div className="grid grid-cols-2 gap-2">
                {PAYMENT_METHODS.map((m) => (
                  <Button key={m} variant={payment === m ? "selected" : "outline"} aria-pressed={payment === m} className="h-12" onClick={() => setPayment(m)}>
                    {t(`ventas_payment_${m}` as "ventas_payment_cash")}
                  </Button>
                ))}
              </div>
            </div>

            {payment === "cash" && (
              <div className="space-y-1.5">
                <p className="text-sm font-medium">{t("pos_cash_received")}</p>
                <div className="flex flex-wrap gap-1.5">
                  {quickCashAmounts(total).map((amount, i) => (
                    <Button key={amount} size="sm" variant={received === amount ? "selected" : "outline"} aria-pressed={received === amount} className="tabular-nums" onClick={() => setReceived(amount)}>
                      {i === 0 ? t("pos_cash_exact") : formatCurrency(amount)}
                    </Button>
                  ))}
                </div>
                <NumericInput value={received || ""} onChange={(v) => setReceived(v)} placeholder={t("pos_cash_other")} aria-label={t("pos_cash_received")} />
              </div>
            )}

            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-sm font-medium">{t("ventas_tip_label")}</span>
                  <NumericInput value={tip || ""} onChange={(v) => setTip(v)} placeholder="0" />
                </label>
                {canDiscount && (
                  <label className="space-y-1">
                    <span className="text-sm font-medium">{t("ventas_discount_label")}</span>
                    <NumericInput value={discount || ""} onChange={(v) => setDiscount(v)} placeholder="0" />
                  </label>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {TIP_PERCENTS.map((p) => {
                  const value = tipFromPercent(subtotal - disc, p)
                  const on = tip > 0 && tip === value
                  return (
                    <Button key={p} size="sm" variant={on ? "selected" : "outline"} aria-pressed={on} onClick={() => setTip(on ? 0 : value)}>
                      {t("pos_tip_percent").replace("{p}", String(p))}
                    </Button>
                  )
                })}
              </div>
            </div>

            {unsent > 0 && (
              <label className="flex items-start justify-between gap-3 rounded-lg border border-border p-3">
                <span className="space-y-0.5">
                  <span className="block text-sm font-medium">{t("pos_pay_send").replace("{n}", String(unsent))}</span>
                  <span className="block text-xs text-muted-foreground">{t("pos_pay_send_desc")}</span>
                </span>
                <Switch checked={sendNew} onCheckedChange={chooseSend} aria-label={t("pos_pay_send").replace("{n}", String(unsent))} />
              </label>
            )}
          </div>

          <div className="space-y-3 border-t border-border bg-muted/50 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 md:flex md:w-72 md:shrink-0 md:flex-col md:border-l md:border-t-0 md:py-4">
            <div className="space-y-1 text-sm">
              {/* El subtotal solo dice algo nuevo cuando algo lo cambia. */}
              {(disc > 0 || taxAdded > 0 || tip > 0) && row(t("ventas_subtotal"), formatCurrency(subtotal))}
              {disc > 0 && row(t("ventas_discount_label"), `− ${formatCurrency(disc)}`)}
              {taxAdded > 0 && row(t("tax_label"), formatCurrency(taxAdded))}
              {tip > 0 && row(t("ventas_tip_label"), formatCurrency(tip))}
              <div className="flex items-baseline justify-between gap-3 md:block md:pt-2">
                <span className="font-medium md:block">{t("pos_checkout_charge")}</span>
                <span className="text-2xl font-bold tabular-nums md:text-3xl">{formatCurrency(total)}</span>
              </div>
              {taxTotal > taxAdded + 0.005 && <p className="text-xs text-muted-foreground">{t("tax_included_note").replace("{amount}", formatCurrency(taxTotal))}</p>}
              {change !== null && (
                <div className="flex items-baseline justify-between gap-3 text-success md:block md:pt-3" role="status">
                  <span className="font-medium md:block">{t("pos_change_label")}</span>
                  <span className="text-xl font-bold tabular-nums md:text-2xl">{formatCurrency(change)}</span>
                </div>
              )}
              {short && <p className="pt-1 text-sm text-warning">{t("pos_cash_short").replace("{n}", formatCurrency(total - received))}</p>}
            </div>
            <div className="space-y-2 md:mt-auto">
              <Button
                size="lg"
                disabled={saving || subtotal <= 0 || short}
                onClick={() =>
                  onConfirm({
                    seats: split,
                    payment,
                    discount: disc,
                    tip: Math.max(tip, 0),
                    received: payment === "cash" && received > 0 ? received : null,
                    sendNew: unsent > 0 && sendNew,
                  })
                }
                className="w-full px-3 tabular-nums"
              >
                <Wallet className="h-4 w-4" />
                {t("pos_checkout_confirm").replace("{total}", formatCurrency(total))}
              </Button>
              <p className="text-xs text-muted-foreground">{t("pos_checkout_note")}</p>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
