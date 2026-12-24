"use client"

/**
 * Estaciones de trabajo en Reportes (docs/428; «todo dato llega a Reportes», docs/270): cuánto
 * vale lo que hay en cada estación (método de valoración del negocio, `valueInventory`), cuántos
 * de sus productos están contados y cuándo se contó por última vez. Sin estaciones no se muestra:
 * son opcionales (docs/424).
 */

import { useMemo } from "react"
import Link from "next/link"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { CalcHelp } from "@/components/calc-help"
import { useCanSeeCosts } from "@/components/cost-gate"
import { useLanguage } from "@/contexts/language-context"
import { useAuth } from "@/contexts/auth-context"
import { useStations } from "@/lib/storage/stations"
import { stationSummary, stationValue } from "@/lib/stations"
import { valueInventory } from "@/lib/inventory-valuation"
import { useValuationMethod } from "@/lib/inventory-valuation-setting"
import { buildPackageContentLookup } from "@/lib/inventory-value"
import { formatCurrency } from "@/lib/currency"
import { formatDate } from "@/lib/date-format"
import type { InventoryItem } from "@/types/inventory"
import type { Ingredient } from "@/types/ingredient"

export function StationsReportCard({ businessId, items, ingredients }: { businessId: string; items: InventoryItem[]; ingredients: Ingredient[] }) {
  const { t } = useLanguage()
  const seeCosts = useCanSeeCosts()
  const { user } = useAuth()
  const { stations } = useStations(businessId === "main" ? null : businessId)
  const [method] = useValuationMethod(businessId, user?.user_metadata as Record<string, unknown> | undefined)
  const lines = useMemo(() => valueInventory(items, ingredients, buildPackageContentLookup(ingredients)).lines, [items, ingredients])
  const rows = useMemo(
    () =>
      stations.stations
        .map((st) => ({
          st,
          value: stationValue(st, lines, method),
          summary: stationSummary(st, items, (i) => (i.stockCountedAt ? "counted" : "uncounted")),
        }))
        .sort((a, b) => seeCosts ? b.value - a.value : a.st.name.localeCompare(b.st.name)),
    [stations, lines, method, items, seeCosts],
  )
  if (rows.length === 0) return null
  const biz = businessId !== "main" ? `?business=${businessId}` : ""
  return (
      <Card className="border-border bg-card" data-testid="stats-stations">
        <CardHeader>
          <div className="flex items-start justify-between gap-2">
            <CardTitle className="text-base">{t("stats_stations_title")}</CardTitle>
            {seeCosts && <CalcHelp
              title={t("stats_stations_title")}
              intro={t("stats_stations_calc_intro")}
              steps={rows.map((r) => ({ label: r.st.name, formula: `${t("stations_products_count").replace("{n}", String(r.summary.total))} → ${formatCurrency(r.value)}` }))}
            />}
          </div>
          {seeCosts && <CardDescription>{t("stats_stations_desc")}</CardDescription>}
        </CardHeader>
        <CardContent className="space-y-2">
          {rows.map(({ st, value, summary }) => (
            <div key={st.id} className="flex flex-col gap-1 rounded-lg border border-border p-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="truncate font-medium">{st.name}</p>
                <p className="text-xs text-muted-foreground">
                  {t("stations_counted_of").replace("{counted}", String(summary.counted)).replace("{total}", String(summary.total))}
                  {" · "}
                  {summary.lastCountAt ? t("stats_stations_last_count").replace("{date}", formatDate(summary.lastCountAt)) : t("stats_stations_never_counted")}
                  {st.responsible?.name ? ` · ${t("stations_responsible_is").replace("{name}", st.responsible.name)}` : ""}
                </p>
              </div>
              {seeCosts && <p className="shrink-0 font-semibold tabular-nums">{formatCurrency(value)}</p>}
            </div>
          ))}
          <p className="pt-1 text-xs text-muted-foreground">
            {t("stats_stations_note")}{" "}
            <Link href={`/inventario${biz}`} className="text-primary hover:underline">
              {t("stats_stations_open")}
            </Link>
          </p>
        </CardContent>
      </Card>
  )
}
