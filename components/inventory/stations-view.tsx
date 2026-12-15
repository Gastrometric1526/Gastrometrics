"use client"

/**
 * Pestaña «Estaciones» de Inventario (docs/424): una tarjeta por estación con su responsable,
 * cuántos productos tiene, «N de M contados» (barra con denominador claro, nunca un % mezclado),
 * los que hay que reponer y su último conteo. Sin valor en dinero: con stock compartido no se
 * puede repartir. Tocar una tarjeta abre su panel con las acciones.
 */

import { openOnActivate } from "@/components/detail-panel"
import { useLanguage } from "@/contexts/language-context"
import { formatDate } from "@/lib/date-format"
import type { Station, StationSummary } from "@/lib/stations"

export function StationsView({
  stations,
  summaries,
  onOpen,
}: {
  stations: Station[]
  summaries: Map<string, StationSummary>
  onOpen: (station: Station) => void
}) {
  const { t } = useLanguage()
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="stations-view">
      {stations.map((s) => {
        const sum = summaries.get(s.id) ?? { total: 0, counted: 0, restock: 0, lastCountAt: null }
        const pct = sum.total > 0 ? Math.round((sum.counted / sum.total) * 100) : 0
        return (
          <li key={s.id}>
            <div
              data-station-card={s.id}
              {...openOnActivate(() => onOpen(s))}
              className="flex h-full cursor-pointer flex-col gap-3 rounded-lg border border-border bg-card p-4 transition-colors hover:bg-accent/60 sm:p-5"
            >
              <div className="min-w-0">
                <p className="break-words text-base font-semibold text-foreground">{s.name}</p>
                <p className="text-xs text-muted-foreground">
                  {s.responsible?.name ? t("stations_responsible_is").replace("{name}", s.responsible.name) : t("stations_responsible_none")}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-sm tabular-nums text-foreground">
                  {t("stations_counted_of").replace("{counted}", String(sum.counted)).replace("{total}", String(sum.total))}
                </p>
                <div
                  className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={sum.total}
                  aria-valuenow={sum.counted}
                  aria-label={t("stations_counted_of").replace("{counted}", String(sum.counted)).replace("{total}", String(sum.total))}
                >
                  <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                </div>
              </div>
              <dl className="mt-auto grid grid-cols-2 gap-2 text-xs">
                <div>
                  <dt className="text-muted-foreground">{t("inventario_stat_restock")}</dt>
                  <dd className={sum.restock > 0 ? "text-sm font-semibold text-destructive" : "text-sm font-semibold text-foreground"}>{sum.restock}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">{t("inventario_col_last_count")}</dt>
                  <dd className="text-sm font-semibold tabular-nums text-foreground">{sum.lastCountAt ? formatDate(sum.lastCountAt) : "—"}</dd>
                </div>
              </dl>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
