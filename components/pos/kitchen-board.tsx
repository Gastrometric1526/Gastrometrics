"use client"

/**
 * Pantalla de cocina (docs/268): una tarjeta por mesa o pedido con lo que hay que preparar, la
 * más antigua primero. «Listo» avisa al salón (la mesa se pone verde); se puede deshacer.
 * Desde docs/443: letra más grande para leer de lejos, «Todo listo» por tarjeta, el total por
 * plato arriba y los pedidos sin mesa ya cobrados, que antes desaparecían al pagar.
 */

import { Check, CheckCheck, ChefHat, Clock, Undo2 } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { useLanguage } from "@/contexts/language-context"
import { kitchenQueue, minutesSince } from "@/lib/pos"
import { isPaidOrder, kitchenTotals } from "@/lib/pos-sale"
import type { PosOrder } from "@/types/pos"

export function KitchenBoard({
  orders,
  onStatus,
  onAllReady,
  now,
}: {
  orders: PosOrder[]
  onStatus: (orderId: string, itemId: string, status: "sent" | "ready") => void
  onAllReady: (orderId: string) => void
  now: Date
}) {
  const { t } = useLanguage()
  const queue = kitchenQueue(orders)
  const totals = kitchenTotals(orders)
  const seatName = (s: number | null) => (!s ? t("pos_seat_table") : t("pos_seat_n").replace("{n}", String(s)))

  if (queue.length === 0) {
    return (
      <Card>
        <CardContent className="space-y-2 py-12 text-center">
          <ChefHat className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="font-medium">{t("pos_kitchen_empty_title")}</p>
          <p className="text-sm text-muted-foreground">{t("pos_kitchen_empty_desc")}</p>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-4">
      {/* Con un solo pedido, el total por plato repetiría la tarjeta. */}
      {queue.length > 1 && (
        <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-3">
          <h2 className="shrink-0 text-sm font-semibold">{t("pos_kitchen_totals")}</h2>
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {totals.map((x) => (
              <span key={x.name}>
                <strong className="tabular-nums">{x.quantity}</strong> {x.name}
              </span>
            ))}
          </p>
        </div>
      )}
      <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3" data-tour="salon-kitchen">
        {queue.map(({ order, items, since }) => {
          const mins = minutesSince(since, now)
          const late = mins >= 15
          const waiting = items.filter((i) => i.status === "sent").length
          const sub = [isPaidOrder(order) ? t("pos_paid_badge") : null, order.waiter].filter(Boolean).join(" · ")
          return (
            <article key={order.id} className={cn("overflow-hidden rounded-lg border bg-card", late ? "border-warning" : "border-border")}>
              <header className={cn("flex items-start justify-between gap-2 px-4 py-3", late ? "bg-warning-soft" : "bg-muted/60")}>
                <div className="min-w-0">
                  <h3 className="text-xl font-bold leading-tight">{order.tableLabel}</h3>
                  {sub && <p className="text-sm text-muted-foreground">{sub}</p>}
                </div>
                <span className={cn("inline-flex shrink-0 items-center gap-1 text-base font-semibold tabular-nums", late ? "text-warning" : "text-muted-foreground")}>
                  <Clock className="h-4 w-4" />
                  {t("pos_tile_minutes").replace("{n}", String(mins))}
                </span>
              </header>
              <ul className="divide-y divide-border">
                {items.map((i) => {
                  const ready = i.status === "ready"
                  return (
                    <li key={i.id} className={cn("flex items-center gap-3 px-4 py-2.5", ready && "bg-success-soft/50")}>
                      <div className="min-w-0 flex-1">
                        <p className={cn("text-base font-semibold leading-snug", ready && "text-muted-foreground line-through")}>
                          <span className="tabular-nums">{i.quantity} ×</span> {i.name}
                        </p>
                        {i.extras.map((e) => (
                          <p key={e.extraId} className="text-sm font-medium text-foreground">
                            + {e.quantity > 1 ? `${e.quantity} × ` : ""}
                            {e.name}
                          </p>
                        ))}
                        {i.note && <p className="text-sm font-semibold text-warning">«{i.note}»</p>}
                        {order.tableId && <p className="text-xs text-muted-foreground">{seatName(i.seat)}</p>}
                      </div>
                      {ready ? (
                        <Button size="sm" variant="ghost" onClick={() => onStatus(order.id, i.id, "sent")}>
                          <Undo2 className="h-4 w-4" />
                          {t("pos_kitchen_undo")}
                        </Button>
                      ) : (
                        <Button size="sm" variant={waiting > 1 ? "outline" : "default"} onClick={() => onStatus(order.id, i.id, "ready")}>
                          <Check className="h-4 w-4" />
                          {t("pos_kitchen_ready")}
                        </Button>
                      )}
                    </li>
                  )
                })}
              </ul>
              {waiting > 1 && (
                <div className="border-t border-border p-3">
                  <Button className="w-full" onClick={() => onAllReady(order.id)}>
                    <CheckCheck className="h-4 w-4" />
                    {t("pos_kitchen_all_ready")}
                  </Button>
                </div>
              )}
            </article>
          )
        })}
      </div>
    </div>
  )
}
