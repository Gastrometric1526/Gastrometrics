"use client"

/** Lo que queda de un encargo o cotización antes de entregarlo (docs/447), con su cálculo. */
import { CalcHelp } from "@/components/calc-help"
import { useLanguage } from "@/contexts/language-context"
import { formatCurrency } from "@/lib/currency"
import { bookingMargin } from "@/lib/bookings"
import type { PosTaxOf } from "@/lib/pos"
import type { ChannelRule } from "@/lib/sales-channels"
import type { Menu } from "@/lib/types/menus"
import type { Booking } from "@/types/booking"
import type { Recipe } from "@/types/recipe"

export function BookingMarginLine({ booking, ...o }: { booking: Booking; recipes: Recipe[]; menus: Menu[]; taxOf?: PosTaxOf; channel?: ChannelRule }) {
  const { t } = useLanguage()
  const m = bookingMargin(booking, o)
  if (!m) return null
  const minus = [m.fee, m.packaging, m.cost].filter((n) => n > 0).map((n) => ` − ${formatCurrency(n)}`).join("")
  return (
    <div className="space-y-1 text-sm">
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-1 text-muted-foreground">
          {t("bk_margin")}
          <CalcHelp
            title={t("bk_margin")}
            steps={[
              { label: t("bk_margin_net"), formula: formatCurrency(m.net) },
              ...(m.fee > 0 ? [{ label: t("bk_margin_fee"), formula: formatCurrency(m.fee) }] : []),
              ...(m.packaging > 0 ? [{ label: t("channels_packaging_label"), formula: formatCurrency(m.packaging) }] : []),
              { label: t("bk_margin_cost"), formula: formatCurrency(m.cost) },
              { label: t("bk_margin"), formula: `${formatCurrency(m.net)}${minus} = ${formatCurrency(m.left)}`, note: t("bk_service_hint") },
            ]}
          />
        </span>
        <span className={m.left < 0 ? "font-semibold tabular-nums text-destructive" : "font-semibold tabular-nums"}>{formatCurrency(m.left)}</span>
      </div>
      {m.missing.length > 0 && <p className="text-xs text-muted-foreground">{t("bk_margin_missing").replace("{names}", m.missing.join(", "))}</p>}
    </div>
  )
}
