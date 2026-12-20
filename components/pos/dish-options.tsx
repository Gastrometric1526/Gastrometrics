"use client"

/**
 * Cantidad, extras, nota y silla de un plato (docs/268). Sirve para agregar uno con cambios y,
 * desde docs/443, para corregir una línea que todavía no se mandó a cocina.
 */

import { useEffect, useState } from "react"
import { Check, Minus, Plus } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import { formatCurrency } from "@/lib/currency"
import { useLanguage } from "@/contexts/language-context"
import { extrasFor, itemUnitPrice } from "@/lib/pos"
import type { ItemEdit } from "@/lib/pos-sale"
import type { PosConfig, PosOrderExtra } from "@/types/pos"
import { GmFavorite, GmSoldOut } from "@/components/icons/gm-icons"

/** Favorito y agotado de un plato de la carta (docs/456). */
export interface DishMarks {
  favorite: boolean
  soldOut: boolean
  onFavorite: () => void
  onSoldOut: () => void
}

export interface DishOptionsTarget {
  name: string
  price: number
  image?: string
  classification: string | null
  /** Lo que ya tiene la línea al corregirla; en un plato nuevo, 1 y la silla elegida. */
  initial: ItemEdit
  editing: boolean
}

export function DishOptions({
  target,
  onClose,
  config,
  seats,
  onSave,
  marks,
}: {
  /** Solo al abrir un plato de la carta: marcarlo favorito o agotado hoy. */
  marks?: DishMarks | null
  target: DishOptionsTarget | null
  onClose: () => void
  config: PosConfig
  /** Sillas de la mesa; 0 en un pedido sin mesa. */
  seats: number
  onSave: (edit: ItemEdit) => void
}) {
  const { t } = useLanguage()
  // El último plato se queda mientras la ventana se cierra, para que no se vacíe a la vista.
  const [shown, setShown] = useState<DishOptionsTarget | null>(null)
  const [quantity, setQuantity] = useState(1)
  const [extras, setExtras] = useState<Record<string, number>>({})
  const [note, setNote] = useState("")
  const [seat, setSeat] = useState<number | null>(null)
  useEffect(() => {
    if (!target) return
    setShown(target)
    setQuantity(target.initial.quantity)
    setExtras(Object.fromEntries(target.initial.extras.map((e) => [e.extraId, e.quantity])))
    setNote(target.initial.note ?? "")
    setSeat(target.initial.seat)
  }, [target])
  if (!shown) return null

  // Lo que la línea ya lleva conserva su precio, aunque el extra cambie o se quite de Ajustes.
  const kept = shown.initial.extras
  const offered = extrasFor(config, shown.classification)
    .map((e) => ({ extraId: e.id, name: e.name, price: e.price, recipeId: e.recipeId }))
    .filter((o) => !kept.some((k) => k.extraId === o.extraId))
  const available = [...kept, ...offered]
  const chosen: PosOrderExtra[] = available
    .filter((e) => (extras[e.extraId] || 0) > 0)
    .map((e) => ({ extraId: e.extraId, name: e.name, price: e.price, recipeId: e.recipeId, quantity: extras[e.extraId] }))
  const total = itemUnitPrice({ unitPrice: shown.price, extras: chosen }) * quantity

  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[calc(92dvh-max(var(--gm-top-legal,0px),var(--gm-top-preview,0px)))] sm:max-h-[calc(92dvh-max(var(--gm-top-legal,0px),var(--gm-top-preview,0px)))] max-w-lg flex-col overflow-hidden">
        <DialogHeader>
          <DialogTitle>{shown.name}</DialogTitle>
          <DialogDescription className="tabular-nums">{shown.price > 0 ? formatCurrency(shown.price) : t("pos_no_price")}</DialogDescription>
        </DialogHeader>

        <div className="-mx-1 min-h-0 flex-1 space-y-5 overflow-y-auto px-1">
          {marks && !shown.editing && (
            <div className="space-y-1.5" data-testid="dish-marks">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Button variant={marks.favorite ? "selected" : "outline"} aria-pressed={marks.favorite} onClick={marks.onFavorite} className="h-auto min-h-11 justify-start gap-2 whitespace-normal text-left">
                  <GmFavorite className="h-4 w-4 shrink-0" aria-hidden />
                  {t(marks.favorite ? "pos_quick_favorite_off" : "pos_quick_favorite_on")}
                </Button>
                <Button variant={marks.soldOut ? "selected" : "outline"} aria-pressed={marks.soldOut} onClick={marks.onSoldOut} className="h-auto min-h-11 justify-start gap-2 whitespace-normal text-left">
                  <GmSoldOut className="h-4 w-4 shrink-0" aria-hidden />
                  {t(marks.soldOut ? "pos_quick_soldout_off" : "pos_quick_soldout_on")}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">{t("pos_quick_marks_hint")}</p>
            </div>
          )}
          <div className="flex items-center gap-4">
            {shown.image && (
              <div className="h-16 w-20 shrink-0 overflow-hidden rounded-lg bg-muted">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={shown.image} alt="" className="h-full w-full object-cover" />
              </div>
            )}
            <div className="flex items-center gap-2">
              <Button size="icon" variant="outline" className="h-12 w-12" onClick={() => setQuantity((q) => Math.max(1, q - 1))} disabled={quantity <= 1} aria-label={t("ventas_less")}>
                <Minus className="h-4 w-4" />
              </Button>
              <span className="w-10 text-center text-xl font-semibold tabular-nums" role="status">
                {quantity}
              </span>
              <Button size="icon" variant="outline" className="h-12 w-12" onClick={() => setQuantity((q) => q + 1)} aria-label={t("ventas_more")}>
                <Plus className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {seats > 0 && shown.editing && (
            <div className="space-y-2">
              <p className="text-sm font-medium">{t("pos_order_for")}</p>
              <div className="flex flex-wrap gap-1.5">
                {[0, ...Array.from({ length: seats }, (_, i) => i + 1)].map((s) => (
                  <Button key={s} size="sm" variant={(seat ?? 0) === s ? "selected" : "outline"} aria-pressed={(seat ?? 0) === s} onClick={() => setSeat(s === 0 ? null : s)}>
                    {s === 0 ? t("pos_seat_table") : t("pos_seat_n").replace("{n}", String(s))}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {available.length > 0 && (
            <div className="space-y-2">
              <p className="text-sm font-medium">{t("pos_extras_title")}</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {available.map((e) => {
                  const q = extras[e.extraId] || 0
                  return (
                    <div key={e.extraId} className={cn("flex items-center gap-2 rounded-lg border p-2 pl-3", q > 0 ? "border-primary bg-primary/5" : "border-border")}>
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-sm font-medium leading-tight">{e.name}</p>
                        <p className="text-xs tabular-nums text-muted-foreground">{e.price > 0 ? `+ ${formatCurrency(e.price)}` : t("pos_extra_free")}</p>
                      </div>
                      {q > 0 && (
                        <>
                          <Button size="icon" variant="outline" onClick={() => setExtras({ ...extras, [e.extraId]: q - 1 })} aria-label={`${t("ventas_less")}: ${e.name}`}>
                            <Minus className="h-3.5 w-3.5" />
                          </Button>
                          <span className="w-5 text-center text-sm tabular-nums">{q}</span>
                        </>
                      )}
                      <Button size="icon" variant={q > 0 ? "outline" : "secondary"} onClick={() => setExtras({ ...extras, [e.extraId]: q + 1 })} aria-label={`${t("ventas_more")}: ${e.name}`}>
                        <Plus className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          <label className="block space-y-1.5">
            <span className="text-sm font-medium">{t("ventas_note_label")}</span>
            <Textarea value={note} maxLength={140} onChange={(e) => setNote(e.target.value)} placeholder={t("pos_note_placeholder")} rows={2} />
          </label>
        </div>

        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:gap-2 sm:space-x-0">
          <Button variant="outline" size="lg" onClick={onClose}>
            {t("common_cancel")}
          </Button>
          <Button size="lg" className="tabular-nums" disabled={!shown.editing && !!marks?.soldOut} onClick={() => onSave({ quantity, extras: chosen, note: note.trim() || null, seat })}>
            {shown.editing ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {t(shown.editing ? "pos_edit_save" : "pos_picker_add").replace("{total}", formatCurrency(total))}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
