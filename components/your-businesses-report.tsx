"use client"

/**
 * «Tus negocios» en Reportes (pedido del dueño, docs/428): solo en el Dashboard personal y solo con
 * los negocios que creó esta cuenta (nunca los de otro dueño donde es invitada). Una fila por
 * negocio con las mismas cuentas que su pestaña Finanzas (`summarizeBusiness`) y un botón a sus
 * Reportes completos. Costos y márgenes solo para quien puede verlos (docs/304).
 */

import { useEffect, useState } from "react"
import Link from "next/link"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { CalcHelp } from "@/components/calc-help"
import { useCanSeeCosts } from "@/components/cost-gate"
import { useLanguage } from "@/contexts/language-context"
import { useAuth } from "@/contexts/auth-context"
import { getAllBusinesses, refreshBusinesses } from "@/lib/storage/businesses"
import { getSalesImports, ensureSalesImportsLoaded } from "@/lib/storage/sales-imports"
import { ensureSellablesLoaded, getSellableRecipes } from "@/lib/storage/products"
import { getMenus, ensureMenusLoaded } from "@/lib/menus"
import { getIngredients, ensureIngredientsLoaded } from "@/lib/storage/ingredients"
import { getInventory, getInventoryHistory, ensureInventoryLoaded, ensureInventoryHistoryLoaded } from "@/lib/storage/inventory"
import { valuationMethodFor } from "@/lib/inventory-valuation-setting"
import { ownBusinesses, summarizeBusiness, type BusinessSummary } from "@/lib/business-report"
import { formatCurrency } from "@/lib/currency"
import { formatDate, formatDateRange } from "@/lib/date-format"

type Row = { id: string; name: string; summary: BusinessSummary }

export function YourBusinessesReport({ refreshKey = 0 }: { refreshKey?: number }) {
  const { t } = useLanguage()
  const { user } = useAuth()
  const canSeeCosts = useCanSeeCosts()
  const [rows, setRows] = useState<Row[] | null>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      await refreshBusinesses().catch(() => null)
      const mine = ownBusinesses(getAllBusinesses(), user?.id)
      await Promise.all(
        mine.flatMap((b) => [
          ensureSalesImportsLoaded(b.id),
          ensureSellablesLoaded(b.id),
          ensureMenusLoaded(b.id),
          ensureIngredientsLoaded(b.id),
          ensureInventoryLoaded(b.id),
          ensureInventoryHistoryLoaded(b.id),
        ].map((p) => p.catch(() => null))),
      )
      if (cancelled) return
      const meta = user?.user_metadata as Record<string, unknown> | undefined
      setRows(
        mine.map((b) => ({
          id: b.id,
          name: b.name,
          summary: summarizeBusiness({
            salesImports: getSalesImports(b.id),
            recipes: getSellableRecipes(b.id),
            menus: getMenus(b.id),
            ingredients: getIngredients(b.id),
            inventory: getInventory(b.id),
            inventoryHistory: getInventoryHistory(b.id),
            valuationMethod: valuationMethodFor(b.id, meta),
          }),
        })),
      )
    })()
    return () => {
      cancelled = true
    }
  }, [user, refreshKey])

  if (!rows || rows.length === 0) return null
  const pct = (n: number | null) => (n === null ? "—" : `${n.toFixed(1)} %`)

  return (
    <Card className="border-border bg-card" data-testid="your-businesses-report">
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <CardTitle className="text-base">{t("your_businesses_title")}</CardTitle>
          <CalcHelp
            title={t("your_businesses_title")}
            intro={t("your_businesses_calc_intro")}
            steps={rows.map((r) => ({
              label: r.name,
              formula: canSeeCosts
                ? `${t("your_businesses_sales")}: ${formatCurrency(r.summary.netRevenue)} · ${t("your_businesses_food_cost")}: ${pct(r.summary.theoreticalCostPercent)} · ${t("your_businesses_margin")}: ${formatCurrency(r.summary.contributionMargin)}`
                : `${t("your_businesses_sales")}: ${formatCurrency(r.summary.netRevenue)}`,
              note: r.summary.unlinkedPercent > 0 ? t("your_businesses_unlinked").replace("{percent}", r.summary.unlinkedPercent.toFixed(0)) : undefined,
            }))}
          />
        </div>
        <CardDescription>{t("your_businesses_desc")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {rows.map(({ id, name, summary: s }) => (
          <div key={id} className="rounded-lg border border-border p-3" data-testid="your-business-row">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <p className="truncate font-medium">{name}</p>
                <p className="text-xs text-muted-foreground">
                  {s.periodStart && s.periodEnd ? formatDateRange(s.periodStart, s.periodEnd) : t("your_businesses_no_sales")}
                </p>
              </div>
              <Button asChild variant="outline" size="sm" className="w-full shrink-0 sm:w-auto">
                <Link href={`/estadisticas?business=${id}&tab=finanzas`}>{t("your_businesses_open")}</Link>
              </Button>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-5">
              <div>
                <dt className="text-xs text-muted-foreground">{t("your_businesses_sales")}</dt>
                <dd className="font-semibold tabular-nums">{formatCurrency(s.netRevenue)}</dd>
              </div>
              {canSeeCosts && (
                <>
                  <div>
                    <dt className="text-xs text-muted-foreground">{t("your_businesses_food_cost")}</dt>
                    <dd className="font-semibold tabular-nums">{pct(s.theoreticalCostPercent)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">{t("your_businesses_margin")}</dt>
                    <dd className="font-semibold tabular-nums">{formatCurrency(s.contributionMargin)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">{t("your_businesses_inventory")}</dt>
                    <dd className="font-semibold tabular-nums">{formatCurrency(s.inventoryValue)}</dd>
                  </div>
                </>
              )}
              <div>
                <dt className="text-xs text-muted-foreground">{t("your_businesses_last_count")}</dt>
                <dd className="font-semibold">{s.lastCountAt ? formatDate(s.lastCountAt) : "—"}</dd>
              </div>
            </dl>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}
