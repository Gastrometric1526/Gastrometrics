"use client"

/** Encargos en preparación dentro de Cocina (docs/448): qué lleva cada uno y para cuándo es. Sin precios. */
import { useState } from "react"
import { CheckCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/contexts/language-context"
import { useToast } from "@/hooks/use-toast"
import { bookingLabel } from "@/lib/bookings"
import { formatWeekdayDate, toIsoDate } from "@/lib/date-format"
import type { Booking } from "@/types/booking"

export function KitchenBookings({ bookings, onReady }: { bookings: Booking[]; onReady: (b: Booking) => Promise<void> }) {
  const { t, language } = useLanguage()
  const { toast } = useToast()
  const [saving, setSaving] = useState<string | null>(null)
  if (!bookings.length) return null
  const today = toIsoDate(new Date())
  const ready = async (b: Booking) => {
    setSaving(b.id)
    try {
      await onReady(b)
      toast({ title: `${bookingLabel(b)}: ${t("bk_status_ready")}` })
    } catch (error) {
      console.error("[encargos] listo:", error)
      toast({ title: t("pos_save_error"), variant: "destructive" })
    } finally {
      setSaving(null)
    }
  }
  return (
    <section className="space-y-3" data-testid="kitchen-bookings">
      <h2 className="text-sm font-semibold">{t("bk_tab")}</h2>
      <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {bookings.map((b) => (
          <article key={b.id} className="overflow-hidden rounded-lg border border-border bg-card">
            <header className="bg-muted/60 px-4 py-3">
              <h3 className="break-words text-xl font-bold leading-tight">{bookingLabel(b)}</h3>
              <p className={b.dueDate <= today ? "text-base font-semibold text-warning" : "text-base text-muted-foreground"}>
                {[b.dueDate === today ? t("bk_today") : formatWeekdayDate(b.dueDate, language, { short: true }), b.dueTime].filter(Boolean).join(" · ")}
              </p>
            </header>
            <ul className="divide-y divide-border">
              {b.items.filter((i) => i.sourceType !== "custom" || i.note).map((i) => (
                <li key={i.id} className="px-4 py-2.5">
                  <p className="text-base font-semibold leading-snug">
                    <span className="tabular-nums">{i.quantity} ×</span> {i.name}
                  </p>
                  {i.note && <p className="text-sm font-semibold text-warning">«{i.note}»</p>}
                </li>
              ))}
              {b.notes && <li className="whitespace-pre-wrap px-4 py-2.5 text-sm">{b.notes}</li>}
            </ul>
            <div className="border-t border-border p-3">
              <Button className="w-full" disabled={saving === b.id} onClick={() => void ready(b)}>
                <CheckCheck className="h-4 w-4" />
                {t("pos_kitchen_all_ready")}
              </Button>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}
