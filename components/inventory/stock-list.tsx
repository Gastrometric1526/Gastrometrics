"use client"

/**
 * Existencias (docs/423, Fase 1 del rediseño de Inventario). Reemplaza la tabla con edición en
 * línea: el nombre manda, la cantidad va con su unidad («2.5 kg»), el estado siempre con texto y
 * tocar un producto abre su panel (editar, contar, pérdida, historial). En la computadora, tabla
 * con columnas opcionales; en el celular, filas de dos líneas (nombre — cantidad, categoría —
 * estado). Nada de esto cambia un cálculo: el stock estimado es el teórico de docs/134.
 */

import { useEffect, useState, type ReactNode } from "react"
import { Columns3 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { openOnActivate } from "@/components/detail-panel"
import { useLanguage } from "@/contexts/language-context"
import { formatCurrency } from "@/lib/currency"
import { formatDate } from "@/lib/date-format"
import { getCategoryLabel, getPresentationLabel } from "@/lib/ingredient-labels"
import { displayStockStatus, estimatedStock, type DisplayStockStatus } from "@/lib/inventory-status"
import { formatQuantity, formatStockAmount } from "@/lib/stock-amount"
import { isBeverageCategory } from "@/lib/beverage"
import type { TheoreticalStockEntry } from "@/lib/theoretical-stock"
import type { InventoryItem } from "@/types/inventory"
import type { TranslationKey } from "@/lib/i18n/translations"
import { cn } from "@/lib/utils"

export type OptionalColumn = "presentation" | "supplier" | "price" | "value"
const COLUMNS_KEY = "gm_inventory_columns"
const DEFAULT_COLUMNS: OptionalColumn[] = ["presentation"]

export const STATUS_LABEL: Record<DisplayStockStatus, TranslationKey> = {
  ok: "inventario_state_ok",
  low: "inventario_state_low",
  reorder: "inventario_state_reorder",
  out: "inventario_state_out",
  uncounted: "inventario_state_uncounted",
}

const STATUS_CLASS: Record<DisplayStockStatus, string> = {
  ok: "bg-success-soft text-success",
  low: "bg-warning-soft text-warning",
  reorder: "bg-danger-soft text-destructive",
  out: "bg-danger-soft text-destructive",
  uncounted: "bg-muted text-muted-foreground",
}

export function StockStatusBadge({ status, className }: { status: DisplayStockStatus; className?: string }) {
  const { t } = useLanguage()
  return (
    <span
      data-stock-status={status}
      className={cn("inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", STATUS_CLASS[status], className)}
    >
      {t(STATUS_LABEL[status])}
    </span>
  )
}

/** Columnas opcionales elegidas (se recuerdan en este aparato). */
export function useInventoryColumns(seeCosts: boolean): [OptionalColumn[], (c: OptionalColumn, on: boolean) => void] {
  const [cols, setCols] = useState<OptionalColumn[]>(DEFAULT_COLUMNS)
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(COLUMNS_KEY) || "null")
      if (Array.isArray(saved)) setCols(saved.filter((c): c is OptionalColumn => ["presentation", "supplier", "price", "value"].includes(c)))
    } catch {
      /* sin almacenamiento: las de fábrica */
    }
  }, [])
  const toggle = (c: OptionalColumn, on: boolean) =>
    setCols((prev) => {
      const next = on ? [...new Set([...prev, c])] : prev.filter((x) => x !== c)
      try {
        localStorage.setItem(COLUMNS_KEY, JSON.stringify(next))
      } catch {
        /* solo por esta vez */
      }
      return next
    })
  // Sin permiso de costos no hay columnas de dinero (docs/304).
  return [seeCosts ? cols : cols.filter((c) => c !== "price" && c !== "value"), toggle]
}

export function ColumnsMenu({ columns, onToggle, seeCosts }: { columns: OptionalColumn[]; onToggle: (c: OptionalColumn, on: boolean) => void; seeCosts: boolean }) {
  const { t } = useLanguage()
  const options: { key: OptionalColumn; label: TranslationKey }[] = [
    { key: "presentation", label: "inventario_table_presentation" },
    { key: "supplier", label: "inventario_supplier_label" },
    ...(seeCosts
      ? ([
          { key: "price", label: "inventario_purchase_price_label" },
          { key: "value", label: "panel_stock_value" },
        ] as const)
      : []),
  ]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="hidden min-h-[40px] gap-2 md:inline-flex" data-testid="inventory-columns">
          <Columns3 className="h-4 w-4" />
          {t("inventario_columns")}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{t("inventario_columns_optional")}</DropdownMenuLabel>
        {options.map((o) => (
          <DropdownMenuCheckboxItem key={o.key} checked={columns.includes(o.key)} onCheckedChange={(v) => onToggle(o.key, v === true)}>
            {t(o.label)}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function StockList({
  items,
  theoreticalStock,
  packageContentOf,
  valueOf,
  columns,
  onOpenDetails,
  stationNamesOf,
  presentationPicker,
}: {
  items: InventoryItem[]
  theoreticalStock: Map<string, TheoreticalStockEntry>
  /** Contenido de un envase (bebidas): «≈ 2.3 × Botella». */
  packageContentOf: (item: InventoryItem) => number | undefined
  /** Valor del producto en el método del negocio (solo con permiso de costos). */
  valueOf: (item: InventoryItem) => number
  columns: OptionalColumn[]
  onOpenDetails: (item: InventoryItem) => void
  /** Con estaciones (docs/424): sus nombres. Sin esta función, no hay columna de estación. */
  stationNamesOf?: (item: InventoryItem) => string[]
  /** Sin presentación (docs/426): la lista para elegirla, que se guarda también en Ingredientes. */
  presentationPicker?: (item: InventoryItem) => ReactNode
}) {
  const { t, language } = useLanguage()
  const show = (c: OptionalColumn) => columns.includes(c)

  const rows = items.map((item) => {
    const theoretical = theoreticalStock.get(item.id)?.theoretical
    const status = displayStockStatus(item.currentStock, item.minStock, theoretical)
    const estimate = estimatedStock(item.currentStock, theoretical)
    const content = isBeverageCategory(item.category) && item.presentation ? packageContentOf(item) : undefined
    const packages =
      estimate !== null && content && content > 0
        ? t("inventario_packages_approx")
            .replace("{count}", formatQuantity(estimate / content))
            .replace("{presentation}", getPresentationLabel(item.presentation || "", language))
        : null
    return {
      item,
      status,
      amount: estimate === null ? "—" : formatStockAmount(estimate, item.unit, language),
      packages,
      min: formatStockAmount(item.minStock || 0, item.unit, language),
      counted: item.stockCountedAt ? formatDate(item.stockCountedAt) : "—",
      stations: stationNamesOf ? stationNamesOf(item).join(", ") : "",
    }
  })

  return (
    <>
      {/* Computadora */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <thead className="border-b border-border">
            <tr className="text-left text-xs font-medium text-muted-foreground">
              <th className="px-4 py-2 font-medium">{t("inventario_table_name")}</th>
              {stationNamesOf && <th className="px-4 py-2 font-medium">{t("stations_column")}</th>}
              <th className="px-4 py-2 text-right font-medium">{t("inventario_col_estimated")}</th>
              <th className="px-4 py-2 text-right font-medium">{t("inventario_min_stock_label")}</th>
              <th className="px-4 py-2 font-medium">{t("inventario_status_label")}</th>
              <th className="px-4 py-2 font-medium">{t("inventario_col_last_count")}</th>
              {show("presentation") && <th className="px-4 py-2 font-medium">{t("inventario_table_presentation")}</th>}
              {show("supplier") && <th className="px-4 py-2 font-medium">{t("inventario_supplier_label")}</th>}
              {show("price") && <th className="px-4 py-2 text-right font-medium">{t("inventario_purchase_price_label")}</th>}
              {show("value") && <th className="px-4 py-2 text-right font-medium">{t("panel_stock_value")}</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r) => (
              <tr
                key={r.item.id}
                data-inventory-row={r.item.id}
                {...openOnActivate(() => onOpenDetails(r.item))}
                className="cursor-pointer transition-colors hover:bg-accent/60"
              >
                <td className="px-4 py-3">
                  <p className="font-medium text-foreground">{r.item.name}</p>
                  <p className="text-xs text-muted-foreground">{getCategoryLabel(r.item.category, language)}</p>
                </td>
                {stationNamesOf && <td className="px-4 py-3 text-muted-foreground">{r.stations || "—"}</td>}
                <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                  <span className="font-semibold text-foreground">{r.amount}</span>
                  {r.packages && <p className="text-xs text-muted-foreground">{r.packages}</p>}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-muted-foreground">{r.min}</td>
                <td className="px-4 py-3">
                  <StockStatusBadge status={r.status} />
                </td>
                <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted-foreground">{r.counted}</td>
                {show("presentation") && (
                  <td className="px-4 py-3 text-muted-foreground">
                    {r.item.presentation
                      ? getPresentationLabel(r.item.presentation, language)
                      : presentationPicker
                        ? presentationPicker(r.item)
                        : "—"}
                  </td>
                )}
                {show("supplier") && <td className="px-4 py-3 text-muted-foreground">{r.item.supplier || "—"}</td>}
                {show("price") && <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{formatCurrency(r.item.price || 0)}</td>}
                {show("value") && <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{formatCurrency(valueOf(r.item))}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Celular: dos líneas por producto */}
      <ul className="divide-y divide-border md:hidden" data-testid="inventory-mobile-list">
        {rows.map((r) => (
          <li key={r.item.id}>
            <div
              data-inventory-row={r.item.id}
              {...openOnActivate(() => onOpenDetails(r.item))}
              className="flex min-h-[56px] cursor-pointer flex-col gap-1 px-4 py-3 active:bg-accent/60"
            >
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 break-words font-medium text-foreground">{r.item.name}</span>
                <span className="shrink-0 font-semibold tabular-nums text-foreground">{r.amount}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate text-xs text-muted-foreground">
                  {/* Línea 2: la estación si la tiene; si no, la categoría (docs/424). */}
                  {r.stations || getCategoryLabel(r.item.category, language)}
                  {r.packages ? ` · ${r.packages}` : ""}
                </span>
                <StockStatusBadge status={r.status} className="shrink-0" />
              </div>
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}
