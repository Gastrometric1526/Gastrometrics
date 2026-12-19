"use client"

/**
 * Pedido de una mesa (docs/268), en un panel lateral como el resto de la app: arriba las
 * sillas (toca una para pedir para ella), en medio lo pedido por silla con su estado, y
 * abajo las acciones apiladas (la principal primero), igual que DetailPanel (docs/219).
 * Botones de al menos 40 px para el dedo del mesero y pre-cuenta en PDF (docs/302).
 */

import { Ban, BellRing, ChefHat, CheckCheck, Minus, Plus, Printer, Receipt, Trash2, Wallet } from "lucide-react"
import { useState } from "react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import { cn } from "@/lib/utils"
import { formatCurrency } from "@/lib/currency"
import { useLanguage } from "@/contexts/language-context"
import { itemTotal, orderTotal, pendingCount } from "@/lib/pos"
import type { PosItemStatus, PosOrder, PosOrderItem, PosVoidReason } from "@/types/pos"

const STATUS_STYLE: Record<PosItemStatus, string> = {
  new: "bg-muted text-muted-foreground",
  sent: "bg-info-soft text-info",
  ready: "bg-success-soft text-success",
  served: "bg-muted text-muted-foreground",
}

export function OrderPanel({
  open,
  onOpenChange,
  title,
  subtitle,
  seats,
  order,
  total,
  seat,
  onSeat,
  onAddDish,
  onQuantity,
  onServed,
  onVoid,
  onPatch,
  onSend,
  onBill,
  onCheckout,
  onPrecheck,
  onRelease,
  canOrder = true,
  canCharge = true,
  canVoid = true,
  canReceipts = true,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  subtitle: string | null
  seats: number
  order: PosOrder | null
  /** Lo que se va a cobrar, con el impuesto si se suma aparte (docs/435). */
  total: number
  seat: number
  onSeat: (seat: number) => void
  onAddDish: () => void
  onQuantity: (itemId: string, quantity: number) => void
  onServed: (itemId: string) => void
  /** Anula un plato ya mandado a cocina, con su motivo (docs/275). */
  onVoid: (itemId: string, reason: PosVoidReason) => void
  onPatch: (patch: Partial<Pick<PosOrder, "guests" | "waiter">>) => void
  onSend: () => void
  onBill: () => void
  onCheckout: () => void
  /** Pre-cuenta en PDF para llevar a la mesa (docs/302). */
  onPrecheck: () => void
  onRelease: () => void
  /** Partes del POS de esta persona (docs/303). */
  canOrder?: boolean
  canCharge?: boolean
  canVoid?: boolean
  canReceipts?: boolean
}) {
  const { t } = useLanguage()
  const [voidTarget, setVoidTarget] = useState<PosOrderItem | null>(null)
  const items = order?.items ?? []
  // Pedido sin mesa (docs/442): no se habla de sillas, comensales ni mesa.
  const noTable = !!order && !order.tableId
  const pending = order ? pendingCount(order) : 0
  const groups = [0, ...Array.from({ length: seats }, (_, i) => i + 1)]
    .map((s) => ({ seat: s, items: items.filter((i) => (i.seat ?? 0) === s) }))
    .filter((g) => g.items.length > 0)
  const addLabel = (s: number) => (noTable ? t("pos_add_dish_plain") : t("pos_add_dish").replace("{seat}", seatName(s)))
  const seatName = (s: number) => (s === 0 ? t("pos_seat_table") : t("pos_seat_n").replace("{n}", String(s)))
  // Una sola acción principal según el momento (docs/273): pedir, mandar a cocina o cobrar.
  const primary: "add" | "send" | "checkout" | null = !canOrder
    ? canCharge && items.length > 0
      ? "checkout"
      : null
    : items.length === 0
      ? "add"
      : pending > 0
        ? "send"
        : order?.status === "bill" && canCharge
          ? "checkout"
          : "add"

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-lg" onOpenAutoFocus={(e) => e.preventDefault()}>
        <SheetHeader className="space-y-1 border-b px-5 py-4 pr-12 text-left">
          <SheetTitle className="flex items-center gap-2">
            {title}
            {order?.status === "bill" && <Badge className="bg-warning-soft text-warning hover:bg-warning-soft">{t("pos_status_bill")}</Badge>}
          </SheetTitle>
          {subtitle && <SheetDescription>{subtitle}</SheetDescription>}
          {canOrder && (
          <div className={cn("grid gap-2 pt-2", !noTable && "grid-cols-2")}>
            {!noTable && <label className="space-y-1">
              <span className="text-xs text-muted-foreground">{t("ventas_guests_label")}</span>
              <Input
                type="number"
                min={0}
                inputMode="numeric"
                value={order?.guests ?? ""}
                max={999}
                onChange={(e) => onPatch({ guests: e.target.value ? Math.min(999, Math.max(0, Math.round(Number(e.target.value) || 0))) : null })}
              />
            </label>}
            <label className="space-y-1">
              <span className="text-xs text-muted-foreground">{t("ventas_waiter_label")}</span>
              <Input value={order?.waiter ?? ""} maxLength={40} onChange={(e) => onPatch({ waiter: e.target.value || null })} placeholder={t("ventas_optional")} />
            </label>
          </div>
          )}
        </SheetHeader>

        {canOrder && !noTable && (
        <div className="border-b px-5 py-3 space-y-2">
          <p className="text-xs font-medium text-muted-foreground">{t("pos_order_for")}</p>
          <div className="flex flex-wrap gap-1.5" data-tour="salon-seats">
            {[0, ...Array.from({ length: seats }, (_, i) => i + 1)].map((s) => (
              <Button key={s} size="sm" variant={seat === s ? "selected" : "outline"} aria-pressed={seat === s} onClick={() => onSeat(s)} className="h-10 min-w-[2.75rem]">
                {seatName(s)}
              </Button>
            ))}
          </div>
        </div>
        )}

        <div className="flex-1 overflow-y-auto px-5 py-3 space-y-4">
          {groups.length === 0 ? (
            <div className="space-y-3 py-6 text-center">
              <p className="text-sm text-muted-foreground">{t(noTable ? "pos_order_empty_plain" : "pos_order_empty")}</p>
              {canOrder && (
                <Button onClick={onAddDish} size="lg" className="gap-2">
                  <Plus className="h-4 w-4" />
                  {addLabel(seat)}
                </Button>
              )}
            </div>
          ) : (
            groups.map((g) => (
              <div key={g.seat} className="space-y-1.5">
                {!noTable && (
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold">{seatName(g.seat)}</p>
                    <p className="text-xs tabular-nums text-muted-foreground">{formatCurrency(orderTotal({ items: g.items }))}</p>
                  </div>
                )}
                {g.items.map((i) => (
                  <div key={i.id} className="rounded-lg border border-border p-2.5 space-y-1">
                    <div className="flex items-start gap-2">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium">
                          {i.quantity} × {i.name}
                        </p>
                        {i.extras.map((e) => (
                          <p key={e.extraId} className="text-xs text-muted-foreground">
                            + {e.quantity > 1 ? `${e.quantity} × ` : ""}
                            {e.name}
                          </p>
                        ))}
                        {i.note && <p className="text-xs italic text-muted-foreground">«{i.note}»</p>}
                      </div>
                      <div className="text-right space-y-1">
                        <p className="text-sm tabular-nums">{formatCurrency(itemTotal(i))}</p>
                        <span className={cn("inline-block rounded px-1.5 py-0.5 text-xs font-medium", STATUS_STYLE[i.status])}>{t(`pos_item_${i.status}` as "pos_item_new")}</span>
                      </div>
                    </div>
                    {i.status === "new" && canOrder && (
                      <div className="flex items-center gap-1.5">
                        <Button size="icon" variant="outline" className="h-10 w-10" onClick={() => onQuantity(i.id, i.quantity - 1)} aria-label={t("ventas_less")}>
                          {i.quantity > 1 ? <Minus className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />}
                        </Button>
                        <span className="w-6 text-center text-sm font-medium tabular-nums">{i.quantity}</span>
                        <Button size="icon" variant="outline" className="h-10 w-10" onClick={() => onQuantity(i.id, i.quantity + 1)} aria-label={t("ventas_more")}>
                          <Plus className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                    {i.status !== "new" && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {i.status === "ready" && canOrder && (
                          <Button size="sm" variant="outline" className="h-9 gap-1.5" onClick={() => onServed(i.id)}>
                            <CheckCheck className="h-3.5 w-3.5" />
                            {t("pos_mark_served")}
                          </Button>
                        )}
                        {canVoid && (
                          <Button size="sm" variant="ghost" className="h-9 gap-1.5 text-muted-foreground" onClick={() => setVoidTarget(i)}>
                            <Ban className="h-3.5 w-3.5" />
                            {t("pos_void_button")}
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ))
          )}
        </div>

        <Separator />
        <div className="px-5 py-3 flex items-center justify-between">
          <span className="text-sm text-muted-foreground">{t("ventas_ticket_total")}</span>
          <span className="text-lg font-semibold tabular-nums">{formatCurrency(total)}</span>
        </div>
        <SheetFooter className="flex-col gap-2 border-t px-5 py-4 sm:flex-col sm:space-x-0" data-tour="salon-actions">
          {primary === "send" && (
            <Button onClick={onSend} size="lg" className="w-full gap-2">
              <ChefHat className="h-4 w-4" />
              {t("pos_send_kitchen_n").replace("{n}", String(pending))}
            </Button>
          )}
          {primary === "checkout" && (
            <Button onClick={onCheckout} size="lg" className="w-full gap-2">
              <Wallet className="h-4 w-4" />
              {t("pos_checkout")} · {formatCurrency(total)}
            </Button>
          )}
          {items.length > 0 && canOrder && (
            <Button variant={primary === "add" ? "default" : "outline"} size={primary === "add" ? "lg" : "default"} onClick={onAddDish} className="w-full gap-2">
              <Plus className="h-4 w-4" />
              {addLabel(seat)}
            </Button>
          )}
          {items.length > 0 && canCharge && (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={onBill} disabled={order?.status === "bill"} className="gap-2">
                <BellRing className="h-4 w-4" />
                {t("pos_ask_bill")}
              </Button>
              {primary !== "checkout" && (
                <Button variant="outline" onClick={onCheckout} className="gap-2">
                  <Wallet className="h-4 w-4" />
                  {t("pos_checkout")}
                </Button>
              )}
              {primary === "checkout" && canOrder && (
                <Button variant="outline" onClick={onSend} disabled={pending === 0} className="gap-2">
                  <ChefHat className="h-4 w-4" />
                  {t("pos_send_kitchen")}
                </Button>
              )}
            </div>
          )}
          {items.length > 0 && canReceipts && (
            <Button variant="ghost" onClick={onPrecheck} className="w-full gap-2 text-muted-foreground">
              <Printer className="h-4 w-4" />
              {t("pos_precheck")}
            </Button>
          )}
          {order && items.length === 0 && canOrder && (
            <Button variant="ghost" onClick={onRelease} className="w-full gap-2 text-muted-foreground">
              <Receipt className="h-4 w-4" />
              {t(noTable ? "pos_release_order" : "pos_release_table")}
            </Button>
          )}
        </SheetFooter>
      </SheetContent>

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
    </Sheet>
  )
}
