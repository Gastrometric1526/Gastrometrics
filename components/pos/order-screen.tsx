"use client"

/**
 * Pantalla de venta (docs/443). Antes, pedir un plato abría un panel y encima una ventana;
 * ahora la carta y la cuenta están juntas: en computadora y tableta, una al lado de la otra;
 * en el celular, una a la vez, con el total siempre abajo para pasar de una a otra.
 *
 * Una cuenta con platos se abre en la cuenta (para ver y cobrar) y una vacía, en la carta.
 * Quien solo cobra ve la cuenta, sin carta (docs/303).
 */

import { useEffect, useMemo, useState } from "react"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import { ArrowLeft, Clock, Receipt } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { formatCurrency } from "@/lib/currency"
import { useLanguage } from "@/contexts/language-context"
import { MenuBrowser } from "@/components/pos/menu-browser"
import { OrderTicket, type OrderTicketProps } from "@/components/pos/order-ticket"
import { DishOptions, type DishOptionsTarget } from "@/components/pos/dish-options"
import { pushRecent, sellableKey } from "@/lib/pos-quick-picks"

/** Recientes de este aparato (docs/456). */
const RECENT_KEY = "gm_pos_recent"
import { minutesSince } from "@/lib/pos"
import { pendingByDish, type ItemEdit } from "@/lib/pos-sale"
import type { ScannerAdapter } from "@/components/barcode/contextual-scanner"
import type { PosCarta, PosSellable } from "@/lib/pos-carta"
import type { PosConfig, PosOrderExtra, PosOrderItem } from "@/types/pos"

type Props = Omit<OrderTicketProps, "onEdit" | "onAddMore" | "noTable"> & {
  /** Mesa o pedido abierto; null = cerrada. */
  openKey: string | null
  onClose: () => void
  title: string
  subtitle: string | null
  seats: number
  seat: number
  onSeat: (seat: number) => void
  cartas: PosCarta[]
  config: PosConfig
  now: Date
  onAdd: (s: PosSellable, quantity: number, extras: PosOrderExtra[], note: string | null) => void
  onEditItem: (itemId: string, edit: ItemEdit) => void
  classificationOf: (item: PosOrderItem) => string | null
  /** Favoritos y agotados de hoy del negocio (docs/456). */
  favorites?: string[]
  soldOut?: string[]
  onFavorite?: (key: string) => void
  onSoldOut?: (key: string) => void
  scanner?: ScannerAdapter
}

export function OrderScreen({ openKey, onClose, title, subtitle, seats, seat, onSeat, cartas, config, now, onAdd, onEditItem, classificationOf, favorites = [], soldOut = [], onFavorite, onSoldOut, scanner, ...ticket }: Props) {
  const { t } = useLanguage()
  const { order, canOrder } = ticket
  const noTable = !!order && !order.tableId
  const [view, setView] = useState<"menu" | "ticket">("menu")
  const [options, setOptions] = useState<{ target: DishOptionsTarget; sellable: PosSellable | null; itemId: string | null } | null>(null)
  // Para lectores de pantalla: en pantalla ya se ve en la marca del plato y en la cuenta.
  const [added, setAdded] = useState("")
  useEffect(() => {
    if (!openKey) return
    setView(canOrder && !order?.items.length ? "menu" : "ticket")
    setOptions(null)
    setAdded("")
    // Solo al abrir otra cuenta, no con cada plato.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openKey])

  const items = useMemo(() => order?.items ?? [], [order])
  const counts = useMemo(() => pendingByDish(items), [items])
  const units = items.reduce((s, i) => s + i.quantity, 0)
  const seatName = (s: number) => (s === 0 ? t("pos_seat_table") : t("pos_seat_n").replace("{n}", String(s)))
  const [recent, setRecent] = useState<string[]>([])
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]")
      if (Array.isArray(saved)) setRecent(saved.filter((k): k is string => typeof k === "string"))
    } catch {}
  }, [])
  const add = (s: PosSellable, quantity: number, extras: PosOrderExtra[], note: string | null) => {
    // Un plato agotado hoy no se anota (docs/456); se vuelve a vender desde sus opciones.
    if (soldOut.includes(sellableKey(s))) {
      setAdded(t("pos_quick_soldout_blocked").replace("{name}", s.name))
      return
    }
    onAdd(s, quantity, extras, note)
    setAdded(t("pos_picker_added").replace("{name}", `${quantity} × ${s.name}`))
    const next = pushRecent(recent, sellableKey(s))
    setRecent(next)
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next))
    } catch {}
  }
  const openNew = (s: PosSellable) =>
    setOptions({
      sellable: s,
      itemId: null,
      target: { name: s.name, price: s.price, image: s.image, classification: s.classification, editing: false, initial: { quantity: 1, extras: [], note: null, seat: seat || null } },
    })
  const openEdit = (i: PosOrderItem) =>
    setOptions({
      sellable: null,
      itemId: i.id,
      target: { name: i.name, price: i.unitPrice, classification: classificationOf(i), editing: true, initial: { quantity: i.quantity, extras: i.extras, note: i.note, seat: i.seat } },
    })

  return (
    <DialogPrimitive.Root open={!!openKey} onOpenChange={(o) => !o && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => e.preventDefault()}
          onInteractOutside={(e) => e.preventDefault()}
          // Las franjas de aviso legal y de vista de equipo van fijas arriba: se empieza debajo.
          style={{ top: "max(var(--gm-top-legal, 0px), var(--gm-top-preview, 0px))" }}
          className="fixed inset-x-0 bottom-0 z-50 flex flex-col bg-background focus:outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0"
          data-pos-order-screen
        >
          <header className="flex items-center gap-2 border-b border-border bg-card px-2 py-2 lg:px-4">
            <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" onClick={onClose} aria-label={t("pos_order_close")} title={t("pos_order_close")}>
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div className="min-w-0 flex-1">
              <DialogPrimitive.Title className="truncate text-lg font-bold leading-tight">{title}</DialogPrimitive.Title>
              {subtitle && <p className="truncate text-xs text-muted-foreground">{subtitle}</p>}
            </div>
            {order?.status === "bill" && <span className="shrink-0 rounded bg-warning-soft px-2 py-1 text-xs font-medium text-warning">{t("pos_status_bill")}</span>}
            {order && items.length > 0 && (
              <span className="inline-flex shrink-0 items-center gap-1 pr-2 text-sm tabular-nums text-muted-foreground">
                <Clock className="h-4 w-4" aria-hidden />
                {t("pos_tile_minutes").replace("{n}", String(minutesSince(order.openedAt, now)))}
              </span>
            )}
          </header>
          <p className="sr-only" role="status">
            {added}
          </p>

          <div className={cn("flex min-h-0 flex-1", !canOrder && "justify-center")}>
            {canOrder && (
              <section aria-label={t("pos_carta_label")} className={cn("min-h-0 min-w-0 flex-1 flex-col lg:flex", view === "menu" ? "flex" : "hidden")}>
                {!noTable && seats > 0 && (
                  <div className="flex items-center gap-3 border-b border-border px-4 py-2 lg:px-5">
                    <p className="hidden shrink-0 text-sm text-muted-foreground sm:block">{t("pos_order_for")}</p>
                    <div className="no-scrollbar -mr-4 flex gap-1.5 overflow-x-auto pr-4" role="group" aria-label={t("pos_order_for")}>
                      {[0, ...Array.from({ length: seats }, (_, i) => i + 1)].map((s) => (
                        <Button key={s} size="sm" variant={seat === s ? "selected" : "outline"} aria-pressed={seat === s} onClick={() => onSeat(s)} className="shrink-0">
                          {seatName(s)}
                        </Button>
                      ))}
                    </div>
                  </div>
                )}
                <MenuBrowser cartas={cartas} counts={counts} onAdd={(s) => add(s, 1, [], null)} onOptions={openNew} favorites={favorites} soldOut={soldOut} recent={recent} scanner={canOrder?scanner:undefined} />
                <div className="border-t border-border bg-card px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 lg:hidden">
                  <Button size="lg" className="w-full justify-between px-4" disabled={units === 0} onClick={() => setView("ticket")}>
                    <span className="inline-flex items-center gap-2">
                      <Receipt className="h-5 w-5" />
                      {t("pos_see_ticket").replace("{n}", String(units))}
                    </span>
                    <span className="tabular-nums">{formatCurrency(ticket.total)}</span>
                  </Button>
                </div>
              </section>
            )}
            <aside
              aria-label={t("pos_ticket_title")}
              className={cn(
                "min-h-0 w-full flex-col bg-card lg:flex",
                canOrder ? "lg:w-[25rem] lg:shrink-0 lg:border-l lg:border-border" : "max-w-xl lg:border-x lg:border-border",
                view === "ticket" || !canOrder ? "flex" : "hidden",
              )}
            >
              <OrderTicket {...ticket} noTable={noTable} onEdit={openEdit} onAddMore={() => setView("menu")} />
            </aside>
          </div>

          <DishOptions
            target={options?.target ?? null}
            onClose={() => setOptions(null)}
            config={config}
            seats={noTable ? 0 : seats}
            marks={
              options?.sellable && onFavorite && onSoldOut
                ? {
                    favorite: favorites.includes(sellableKey(options.sellable)),
                    soldOut: soldOut.includes(sellableKey(options.sellable)),
                    onFavorite: () => options.sellable && onFavorite(sellableKey(options.sellable)),
                    onSoldOut: () => options.sellable && onSoldOut(sellableKey(options.sellable)),
                  }
                : null
            }
            onSave={(edit) => {
              if (options?.sellable) add(options.sellable, edit.quantity, edit.extras, edit.note)
              else if (options?.itemId) onEditItem(options.itemId, edit)
              setOptions(null)
            }}
          />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
