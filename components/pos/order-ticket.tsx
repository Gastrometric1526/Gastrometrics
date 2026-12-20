"use client"

/**
 * La cuenta (docs/443; antes era el panel del pedido, docs/268): lo pedido por silla con su
 * estado, el total y las acciones. Una sola acción principal según el momento
 * (`primaryAction`, lib/pos-sale.ts). Lo anotado se corrige tocándolo; lo que ya está en cocina
 * solo se anula, con su motivo (docs/275).
 */

import { Ban, BellRing, CheckCheck, ChefHat, Minus, Pencil, Plus, Printer, Trash2, Wallet } from "lucide-react"
import { useState } from "react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import { formatCurrency } from "@/lib/currency"
import { useLanguage } from "@/contexts/language-context"
import { itemTotal, orderTotal, pendingCount, seatsInOrder } from "@/lib/pos"
import { primaryAction } from "@/lib/pos-sale"
import type { PosItemStatus, PosOrder, PosOrderItem, PosVoidReason } from "@/types/pos"

const STATUS_STYLE: Record<PosItemStatus, string> = {
  new: "bg-warning-soft text-warning",
  sent: "bg-info-soft text-info",
  ready: "bg-success-soft text-success",
  served: "bg-muted text-muted-foreground",
}

export interface OrderTicketProps {
  order: PosOrder | null
  /** Pedido sin mesa (docs/442): no se habla de sillas, comensales ni mesa. */
  noTable: boolean
  /** Lo que se va a cobrar, con el impuesto si se suma aparte (docs/435). */
  total: number
  onQuantity: (itemId: string, quantity: number) => void
  onEdit: (item: PosOrderItem) => void
  onServed: (itemId: string) => void
  onVoid: (itemId: string, reason: PosVoidReason) => void
  onPatch: (patch: Partial<Pick<PosOrder, "guests" | "waiter">>) => void
  onSend: () => void
  onBill: () => void
  onCheckout: () => void
  /** Pre-cuenta en PDF para llevar a la mesa (docs/302). */
  onPrecheck: () => void
  onRelease: () => void
  /** En el celular, volver a la carta para seguir pidiendo. */
  onAddMore: () => void
  /** Partes del POS de esta persona (docs/303). */
  canOrder: boolean
  canCharge: boolean
  canVoid: boolean
  canReceipts: boolean
}

export function OrderTicket({
  order,
  noTable,
  total,
  onQuantity,
  onEdit,
  onServed,
  onVoid,
  onPatch,
  onSend,
  onBill,
  onCheckout,
  onPrecheck,
  onRelease,
  onAddMore,
  canOrder,
  canCharge,
  canVoid,
  canReceipts,
}: OrderTicketProps) {
  const { t } = useLanguage()
  const [voidTarget, setVoidTarget] = useState<PosOrderItem | null>(null)
  const items = order?.items ?? []
  const pending = order ? pendingCount(order) : 0
  const seatName = (s: number) => (s === 0 ? t("pos_seat_table") : t("pos_seat_n").replace("{n}", String(s)))
  // Por silla, también las que ya no están en el plano: si la mesa se achicó, su pedido sigue aquí.
  const groups = (order ? seatsInOrder(order) : []).map((s) => ({ seat: s, items: items.filter((i) => (i.seat ?? 0) === s) }))
  const primary = primaryAction({ items: items.length, pending, noTable, canOrder, canCharge })

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3">
        {canOrder && (
          <div className={cn("grid gap-2", !noTable && "grid-cols-[6.5rem_minmax(0,1fr)]")}>
            {!noTable && (
              <label className="space-y-1">
                <span className="text-xs text-muted-foreground">{t("ventas_guests_label")}</span>
                <Input
                  type="number"
                  min={0}
                  max={999}
                  inputMode="numeric"
                  value={order?.guests ?? ""}
                  onChange={(e) => onPatch({ guests: e.target.value ? Math.min(999, Math.max(0, Math.round(Number(e.target.value) || 0))) : null })}
                />
              </label>
            )}
            <label className="space-y-1">
              <span className="text-xs text-muted-foreground">{t("ventas_waiter_label")}</span>
              <Input value={order?.waiter ?? ""} maxLength={40} onChange={(e) => onPatch({ waiter: e.target.value || null })} placeholder={t("ventas_optional")} />
            </label>
          </div>
        )}

        {groups.length === 0 && <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">{t("pos_ticket_empty")}</p>}

        {groups.map((g) => (
          <section key={g.seat}>
            {!noTable && (
              <div className="flex items-center justify-between pb-1">
                <h3 className="text-sm font-semibold">{seatName(g.seat)}</h3>
                <p className="text-xs tabular-nums text-muted-foreground">{formatCurrency(orderTotal({ items: g.items }))}</p>
              </div>
            )}
            <ul className="divide-y divide-border border-y border-border">
              {g.items.map((i) => {
                const editable = i.status === "new" && canOrder
                const detail = (
                  <>
                    <span className="block text-sm font-medium leading-snug text-foreground">
                      {!editable && <span className="tabular-nums">{i.quantity} × </span>}
                      {i.name}
                      {editable && <Pencil className="ml-1.5 inline h-3 w-3 text-muted-foreground" aria-hidden />}
                    </span>
                    {i.extras.map((e) => (
                      <span key={e.extraId} className="block text-xs text-muted-foreground">
                        + {e.quantity > 1 ? `${e.quantity} × ` : ""}
                        {e.name}
                      </span>
                    ))}
                    {i.note && <span className="block text-xs italic text-muted-foreground">«{i.note}»</span>}
                  </>
                )
                return (
                  <li key={i.id} className="space-y-1 py-2.5">
                    <div className="flex items-start gap-3">
                      {editable ? (
                        <button
                          type="button"
                          onClick={() => onEdit(i)}
                          aria-label={t("pos_edit_line_aria").replace("{name}", i.name)}
                          className="flex min-h-[36px] min-w-0 flex-1 flex-col justify-start rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {detail}
                        </button>
                      ) : (
                        <div className="min-w-0 flex-1">{detail}</div>
                      )}
                      <p className="shrink-0 text-sm font-medium tabular-nums">{formatCurrency(itemTotal(i))}</p>
                    </div>
                    <div className="flex min-h-[40px] flex-wrap items-center justify-between gap-1.5">
                      <span className={cn("rounded px-1.5 py-0.5 text-xs font-medium", STATUS_STYLE[i.status])}>{t(`pos_item_${i.status}` as "pos_item_new")}</span>
                      {editable && (
                        <div className="flex items-center gap-1">
                          <Button size="icon" variant="outline" onClick={() => onQuantity(i.id, i.quantity - 1)} aria-label={`${t("ventas_less")}: ${i.name}`}>
                            {i.quantity > 1 ? <Minus className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />}
                          </Button>
                          <span className="w-8 text-center text-sm font-semibold tabular-nums">{i.quantity}</span>
                          <Button size="icon" variant="outline" onClick={() => onQuantity(i.id, i.quantity + 1)} aria-label={`${t("ventas_more")}: ${i.name}`}>
                            <Plus className="h-4 w-4" />
                          </Button>
                        </div>
                      )}
                      {i.status !== "new" && (
                        <div className="flex flex-wrap items-center gap-1">
                          {i.status === "ready" && canOrder && (
                            <Button size="sm" variant="outline" onClick={() => onServed(i.id)}>
                              <CheckCheck className="h-4 w-4" />
                              {t("pos_mark_served")}
                            </Button>
                          )}
                          {canVoid && (
                            <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => setVoidTarget(i)}>
                              <Ban className="h-4 w-4" />
                              {t("pos_void_button")}
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>

      <div className="space-y-2 border-t border-border bg-card px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
        <div className="flex items-baseline justify-between gap-3 pb-1">
          <span className="text-sm text-muted-foreground">{t("ventas_ticket_total")}</span>
          <span className="text-2xl font-bold tabular-nums">{formatCurrency(total)}</span>
        </div>
        {/* Celular: mandar a todo el ancho y, debajo, agregar y cobrar. Desde lg la carta está al lado. */}
        {(items.length > 0 || canOrder) && (
          <div className={cn("flex flex-wrap gap-2", items.length === 0 && "lg:hidden")}>
            {canOrder && pending > 0 && (
              <Button size="lg" variant={primary === "send" ? "default" : "outline"} className="w-full px-3 lg:w-auto lg:flex-[1.6]" onClick={onSend}>
                <ChefHat className="h-4 w-4" />
                {t("pos_send_kitchen_n").replace("{n}", String(pending))}
              </Button>
            )}
            {canOrder && (
              <Button size="lg" variant={items.length ? "outline" : "default"} className="flex-1 px-3 lg:hidden" onClick={onAddMore}>
                <Plus className="h-4 w-4" />
                {t("pos_add_dish_plain")}
              </Button>
            )}
            {canCharge && items.length > 0 && (
              <Button size="lg" variant={primary === "checkout" ? "default" : "outline"} className="flex-1 px-3" onClick={onCheckout}>
                <Wallet className="h-4 w-4" />
                {t("pos_checkout")}
              </Button>
            )}
          </div>
        )}
        {order && (
          <div className="flex flex-wrap justify-center gap-x-1">
            {items.length > 0 && canCharge && !noTable && order.status !== "bill" && (
              <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={onBill}>
                <BellRing className="h-4 w-4" />
                {t("pos_ask_bill")}
              </Button>
            )}
            {items.length > 0 && canReceipts && (
              <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={onPrecheck}>
                <Printer className="h-4 w-4" />
                {t("pos_precheck")}
              </Button>
            )}
            {items.length === 0 && canOrder && (
              <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={onRelease}>
                <Trash2 className="h-4 w-4" />
                {t(noTable ? "pos_release_order" : "pos_release_table")}
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Anular un plato ya mandado (docs/275): siempre con motivo, para que Reportes lo cuente bien. */}
      <Dialog open={!!voidTarget} onOpenChange={(o) => !o && setVoidTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("pos_void_title").replace("{name}", voidTarget ? `${voidTarget.quantity} × ${voidTarget.name}` : "")}</DialogTitle>
            <DialogDescription>{t("pos_void_desc")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {(["not_made", "waste", "courtesy"] as PosVoidReason[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => {
                  if (voidTarget) onVoid(voidTarget.id, r)
                  setVoidTarget(null)
                }}
                className="w-full rounded-lg border border-border bg-card p-3 text-left transition hover:border-primary"
              >
                <span className="block text-sm font-medium">{t(`pos_void_${r}` as "pos_void_not_made")}</span>
                <span className="block text-xs text-muted-foreground">{t(`pos_void_${r}_desc` as "pos_void_not_made_desc")}</span>
              </button>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setVoidTarget(null)}>
              {t("common_cancel")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
