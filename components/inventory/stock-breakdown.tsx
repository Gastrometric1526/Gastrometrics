"use client"

/**
 * «¿De dónde sale este número?» del stock estimado (docs/423): último conteo + compras recibidas
 * − consumo por ventas − pérdidas = estimado, con las cifras del motor de siempre
 * (`computeTheoreticalStock`, docs/134). Solo muestra; no calcula nada propio.
 */

import { useLanguage } from "@/contexts/language-context"
import { formatDate } from "@/lib/date-format"
import { formatStockAmount } from "@/lib/stock-amount"
import type { TheoreticalStockEntry } from "@/lib/theoretical-stock"
import type { InventoryItem } from "@/types/inventory"

export function StockBreakdown({ item, entry }: { item: InventoryItem; entry?: TheoreticalStockEntry }) {
  const { t, language } = useLanguage()
  const amount = (n: number) => formatStockAmount(n, item.unit, language)

  if (!entry) {
    return (
      <section className="space-y-1 pb-4" data-testid="stock-breakdown">
        <h3 className="text-sm font-semibold">{t("inventario_breakdown_title")}</h3>
        <p className="text-sm text-muted-foreground">
          {item.currentStock === null || item.currentStock === undefined ? t("inventario_breakdown_never_counted") : t("inventario_breakdown_no_moves")}
        </p>
      </section>
    )
  }

  const lines: { label: string; value: string; sign?: "+" | "−" }[] = [
    { label: t("inventario_breakdown_count").replace("{date}", formatDate(entry.baselineAt)), value: amount(entry.baseline) },
    ...(entry.received ? [{ label: t("inventario_breakdown_received"), value: amount(entry.received), sign: "+" as const }] : []),
    ...(entry.consumed ? [{ label: t("inventario_breakdown_sales"), value: amount(entry.consumed), sign: "−" as const }] : []),
    ...(entry.lost ? [{ label: t("inventario_breakdown_losses"), value: amount(entry.lost), sign: "−" as const }] : []),
  ]

  return (
    <section className="space-y-2 pb-4" data-testid="stock-breakdown">
      <h3 className="text-sm font-semibold">{t("inventario_breakdown_title")}</h3>
      <dl className="rounded-lg border border-border text-sm">
        {lines.map((l) => (
          <div key={l.label} className="flex items-baseline justify-between gap-3 border-b border-border px-3 py-2 last:border-b-0">
            <dt className="text-muted-foreground">{l.label}</dt>
            <dd className="whitespace-nowrap tabular-nums">
              {l.sign ? `${l.sign} ` : ""}
              {l.value}
            </dd>
          </div>
        ))}
        <div className="flex items-baseline justify-between gap-3 border-t-2 border-foreground px-3 py-2 font-semibold">
          <dt>{t("inventario_col_estimated")}</dt>
          <dd className="whitespace-nowrap tabular-nums">{amount(entry.theoretical)}</dd>
        </div>
      </dl>
      <p className="text-xs text-muted-foreground">{t("inventario_breakdown_note")}</p>
      {entry.theoretical < 0 && <p className="text-xs text-warning">{t("inventario_breakdown_negative")}</p>}
    </section>
  )
}
