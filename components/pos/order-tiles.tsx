"use client"

/**
 * Pedidos sin mesa en tarjetas (docs/443): para llevar, domicilio y los canales propios. Cada
 * uno dice su total, cuánto lleva abierto y cómo va en cocina. Los ya cobrados que faltan
 * preparar o entregar siguen aquí como «Pagado» hasta tocar «Entregado».
 */

import { BellRing, CheckCheck, ChefHat, Clock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { formatCurrency } from "@/lib/currency"
import { useLanguage } from "@/contexts/language-context"
import { tableTile } from "@/lib/pos-waiter"
import { isPaidOrder } from "@/lib/pos-sale"
import type { PosOrder } from "@/types/pos"

export function OrderTiles({ orders, now, onOpen, onDeliver, canDeliver }: { orders: PosOrder[]; now: Date; onOpen: (id: string) => void; onDeliver: (order: PosOrder) => void; canDeliver: boolean }) {
  const { t } = useLanguage()
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" role="list">
      {orders.map((o) => {
        const info = tableTile(o, now)
        const paid = isPaidOrder(o)
        const cooking = o.items.some((i) => i.status === "sent")
        const names = o.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")
        const body = (
          <>
            <span className="flex items-start justify-between gap-2">
              <span className="min-w-0 text-base font-bold leading-tight text-foreground">{o.tableLabel}</span>
              {paid ? (
                <span className="shrink-0 rounded bg-success-soft px-1.5 py-0.5 text-xs font-medium text-success">{t("pos_paid_badge")}</span>
              ) : (
                <span className="shrink-0 text-base font-semibold tabular-nums text-foreground">{formatCurrency(info.total)}</span>
              )}
            </span>
            <span className="line-clamp-2 block text-sm text-muted-foreground">{names || t("pos_ticket_empty_short")}</span>
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" />
                {t("pos_tile_minutes").replace("{n}", String(info.minutes))}
              </span>
              {info.pending > 0 && (
                <span className="inline-flex items-center gap-1 font-medium text-primary">
                  <ChefHat className="h-3.5 w-3.5" />
                  {t("pos_tile_pending").replace("{n}", String(info.pending))}
                </span>
              )}
              {cooking && (
                <span className="inline-flex items-center gap-1 text-info">
                  <ChefHat className="h-3.5 w-3.5" />
                  {t("pos_item_sent")}
                </span>
              )}
              {info.ready > 0 && !cooking && (
                <span className="inline-flex items-center gap-1 font-semibold text-success">
                  <BellRing className="h-3.5 w-3.5" />
                  {t("pos_order_ready")}
                </span>
              )}
            </span>
          </>
        )
        const frame = cn("flex flex-col gap-2 rounded-lg border-2 bg-card p-3 text-left", info.ready > 0 && !cooking ? "border-success" : "border-border")
        return paid ? (
          <div key={o.id} role="listitem" data-paid-order className={frame}>
            {body}
            {canDeliver && (
              <Button variant="outline" size="sm" className="mt-auto w-full" onClick={() => onDeliver(o)}>
                <CheckCheck className="h-4 w-4" />
                {t("pos_deliver")}
              </Button>
            )}
          </div>
        ) : (
          <div key={o.id} role="listitem">
            <button type="button" onClick={() => onOpen(o.id)} className={cn(frame, "h-full w-full transition hover:border-primary active:scale-[0.99]")}>
              {body}
            </button>
          </div>
        )
      })}
    </div>
  )
}
