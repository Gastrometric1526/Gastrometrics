/** Custom report sections, with explicit distinction between period and current-state data. */
import {financialPurchaseValuation,type PurchaseValuation} from "@/lib/financial-purchase-valuation"
import type {ConfirmedReceipt,ConfirmedReceiptReturn} from "@/lib/confirmed-receipt-report"
import { formatDate, toIsoDate, inPeriodDays, localDayOf } from "@/lib/date-format"
import { aggregateSalesByDish, aggregateSalesByPeriod, linkedContribution, periodsTotals, salesCoverage, computeCOGS, computePrimeCost, prorateMonthlyExpense, buildSimplifiedPnL, type SalesGranularity } from "@/lib/sales-analytics"
import { summarizeTickets } from "@/lib/manual-sales"
import { summarizeCashUps } from "@/lib/cash-up"
import { collectPriceObservations, summarizeIngredients, summarizeSuppliers, type PriceChangeLike } from "@/lib/supplier-insights"
import { mermaInsights } from "@/lib/merma-insights"
import { forecastSales, addDays } from "@/lib/forecast"
import { laborInRange, laborCostForFinance } from "@/lib/labor"
import { stationSummary, stationValue, type StationsDoc } from "@/lib/stations"
import { valueInventory, type ValuationMethod } from "@/lib/inventory-valuation"
import { buildPackageContentLookup } from "@/lib/inventory-value"
import { recipeServingCost } from "@/lib/menu-cost"
import { unitCostPercent, unitMarginAmount } from "@/lib/recipe-pricing"
import { SUBRECIPE_CLASSIFICATION, type Recipe } from "@/types/recipe"
import type { Ingredient } from "@/types/ingredient"
import type { InventoryItem, InventorySnapshot } from "@/types/inventory"
import type { PurchaseOrder } from "@/types/purchase-order"
import type { SalesImport } from "@/types/sales-import"
import type { Menu } from "@/lib/types/menus"
import type { BusinessExpenses } from "@/types/business"
import type { StaffSchedule } from "@/lib/staff-schedule"
import type { TranslationKey } from "@/lib/i18n/translations"
import { formatCurrency, formatUnitPrice } from "@/lib/currency"
import { channelLabel } from "@/lib/sales-channels"
import type { SalesChannel } from "@/types/sales-import"

import {TIMING_METRICS, buildServiceTimingReport, timingModeLabel, timingContextLabel, timingMetricLabel, timingMinutes, timingWeekLabel, type TimingCard} from "@/lib/service-timing-report"

export type ReportRange = { from: string; to: string }
export type ReportPreset = "week" | "month" | "year" | "custom"
export function presetReportRange(preset: Exclude<ReportPreset, "custom">, today = toIsoDate(new Date())): ReportRange {
  return { from: preset === "week" ? addDays(today, -6) : preset === "month" ? today.slice(0, 7) + "-01" : today.slice(0, 4) + "-01-01", to: today }
}
function validDay(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(s + "T12:00:00")
  return !Number.isNaN(d.getTime()) && toIsoDate(d) === s
}
export function validReportRange(range: ReportRange): boolean {
  return validDay(range.from) && validDay(range.to) && range.from <= range.to
}
/** Filter individual lines before grouping, using the exact same date fallback as Sales History. */
export function reportSalesInRange(imports: SalesImport[], range: ReportRange): SalesImport[] {
  return imports.flatMap((imp) => {
    const lines = imp.lines.filter((line) => inPeriodDays(line.date || imp.periodStart || imp.importedAt, range.from, range.to))
    return lines.length ? [{ ...imp, lines }] : []
  })
}

export const REPORT_OPTIONS = [
  { id: "overview", label: "estadisticas_tab_panorama", current: true },
  { id: "recipes", label: "report_export_recipe_costs", current: true },
  { id: "inventory", label: "equipo_pdf_kind_inventory", current: true },
  { id: "serviceTiming", label: "service_timing_title", current: false },
  { id: "stations", label: "stats_stations_title", current: true },
  { id: "purchases", label: "equipo_pdf_kind_purchase_order", current: false },
  { id: "suppliers", label: "estadisticas_tab_proveedores", current: false },
  { id: "priceHistory", label: "estadisticas_price_history_title", current: false },
  { id: "waste", label: "estadisticas_tab_merma", current: true },
  { id: "forecast", label: "forecast_title", current: true },
  { id: "staff", label: "estadisticas_tab_personal", current: false },
  { id: "sales", label: "sales_history_title", current: false },
  { id: "dishes", label: "report_export_sales_dishes", current: false },
  { id: "tickets", label: "ventas_tables_title", current: false },
  { id: "cash", label: "cashup_summary_title", current: false },
  { id: "finance", label: "finanzas_pnl_title", current: false },
] as const satisfies readonly { id: string; label: TranslationKey; current: boolean }[]
export type ReportSectionId = (typeof REPORT_OPTIONS)[number]["id"]
export function allowedReportOptions(access: { finance: boolean; staff: boolean; cash: boolean; serviceTiming?:boolean }) {
  return REPORT_OPTIONS.filter(({ id }) =>
    id === "serviceTiming" ? access.serviceTiming===true :
    id === "staff" ? access.staff :
    id === "cash" ? access.finance && access.cash :
    ["sales", "dishes", "tickets", "finance"].includes(id) ? access.finance : true,
  )
}
type T = (key: TranslationKey) => string
export type ReportChartPoint = { label: string; amount: number | null; display: string; x?: number }
export interface ReportChart {
  title: string
  note?: string
  kind: "bar" | "line" | "progress" | "composition"
  points: ReportChartPoint[]
}
export const REPORT_GROUPS = [
  "report_group_overview", "report_group_sales", "report_group_kitchen",
  "report_group_purchases", "report_group_staff", "report_group_finance",
] as const satisfies readonly TranslationKey[]
const GROUP_BY_SECTION: Record<ReportSectionId, number> = {
  overview: 0, sales: 1, dishes: 1, tickets: 1, recipes: 2, inventory: 2, stations: 2, serviceTiming:2,
  purchases: 3, suppliers: 3, priceHistory: 3, waste: 3, staff: 4, forecast: 4, finance: 5, cash: 5,
}
export interface ReportTable {
  title: string
  note?: string
  columns: string[]
  rows: string[][]
  highlights?: { label: string; value: string }[]
  chart?: { label: string; amount: number; display: string }[]
  charts?: ReportChart[]
  group?: number
  groupTitle?: string
  summaryOnly?: boolean
  section?: ReportSectionId
}
export interface ReportData {
  recipes: Recipe[]
  sellables: Recipe[]
  ingredients: Ingredient[]
  menus: Menu[]
  inventory: InventoryItem[]
  inventoryHistory: InventorySnapshot[]
  orders: PurchaseOrder[]
  confirmedReceipts?: readonly ConfirmedReceipt[] | null
  confirmedReceiptReturns?: readonly ConfirmedReceiptReturn[] | null
  currency?: string
  sales: SalesImport[]
  changes: PriceChangeLike[]
  serviceTimingCards?:readonly TimingCard[]
  stations: StationsDoc
  staff: StaffSchedule
  expenses?: BusinessExpenses
  valuationMethod: ValuationMethod
}

export function buildReportTables(data: ReportData, selection: readonly ReportSectionId[], range: ReportRange, grouping: SalesGranularity, t: T, today = toIsoDate(new Date()), full = false): ReportTable[] {
  if (!validReportRange(range)) throw new Error("invalid-report-range")
  const out: ReportTable[] = []
  const selected = new Set(selection)
  const title = (id: ReportSectionId) => t(REPORT_OPTIONS.find((o) => o.id === id)!.label)
  const current = t("report_export_current") + " · " + formatDate(today)
  const period = formatDate(range.from) + " – " + formatDate(range.to)
  const value = (n: number) => formatCurrency(n)
  const pct = (n: number) => n.toFixed(1) + "%"
  const missing = "—"
  const push = (id: ReportSectionId, columns: string[], rows: string[][], note = REPORT_OPTIONS.find((o) => o.id === id)!.current ? current : period, customTitle = title(id)) => {
    out.push({ title: customTitle, columns, rows, note, group: GROUP_BY_SECTION[id], groupTitle: t(REPORT_GROUPS[GROUP_BY_SECTION[id]]), section: id })
  }
  const metrics = (id: ReportSectionId, rows: [string, string][], note?: string) =>
    push(id, [t("report_export_metric"), t("report_export_value")], rows, note)

  const receiptRows=(p:PurchaseValuation):[string,string][]=>[
    [t("receipt_finance_gross_label"),p.complete||p.hasKnownGross?value(p.gross):missing],
    [t("receipt_finance_standalone_label"),p.complete||p.standaloneLines.length?value(p.standaloneGross):missing],
    [t("receipt_finance_returns_label"),p.complete||p.returns!==0?value(p.returns):missing],
    ...(p.complete?[[t("receipt_finance_net_label"),value(p.net)] as [string,string]]:[]),
    [t("receipt_finance_unknown").replace("{count}",String(p.unknownLines)),p.ledgerUnavailable?missing:String(p.unknownLines)],
    [t("receipt_finance_currency").replace("{count}",String(p.currencyMismatches)),p.ledgerUnavailable?missing:String(p.currencyMismatches)],
    [t("receipt_finance_missing_order").replace("{count}",String(p.missingAttached)),p.ledgerUnavailable?missing:String(p.missingAttached)],
  ]
  const receiptNote=(p:PurchaseValuation)=>period+" · "+t("receipt_finance_report_note")+(!p.complete?" · "+t("receipt_finance_incomplete"):"")+(p.ledgerUnavailable?" · "+t("receipt_finance_unavailable"):"")
  const last = () => out[out.length - 1]
  const point = (label: string, amount: number | null, format = value): ReportChartPoint => ({
    label, amount: amount !== null && Number.isFinite(amount) ? amount : null,
    display: amount === null || !Number.isFinite(amount) ? missing : format(amount),
  })
  const limited = (shown: number, total: number) => t("report_chart_subset").replace("{shown}", String(shown)).replace("{total}", String(total))
  const chart = (title: string, points: ReportChartPoint[], kind: ReportChart["kind"] = "bar", note?: string) => {
    if (!points.some((p) => p.amount !== null && Number.isFinite(p.amount))) return
    ;(last().charts ??= []).push({ title, kind, points, note })
  }
  const top = (title: string, points: ReportChartPoint[], kind: ReportChart["kind"] = "bar", limit = 5) => {
    const valid = points.filter((p) => p.amount !== null && Number.isFinite(p.amount))
    const shown = [...valid].sort((a, b) => Math.abs(b.amount!) - Math.abs(a.amount!)).slice(0, limit)
    chart(title, shown, kind, shown.length < valid.length ? limited(shown.length, valid.length) : undefined)
  }
  const highlight = (rows: [string, string][]) => { last().highlights = rows.map(([label, value]) => ({label, value})) }
  const clipped = (start: string, end: string) => {
    const a = start < range.from ? range.from : start, b = end > range.to ? range.to : end
    return formatDate(a) + (b === a ? "" : " – " + formatDate(b))
  }

  const realIngredients = data.ingredients.filter((i) => i.category !== SUBRECIPE_CLASSIFICATION)
  const priced = data.recipes.filter((r) => !r.isSubRecipe && r.classification !== SUBRECIPE_CLASSIFICATION && (r.unitPrice || 0) > 0 && (r.costPerServing || 0) >= 0)
  const knownRecipe = (r: Recipe) => (typeof r.costPerServing === "number" && Number.isFinite(r.costPerServing)) || (typeof r.totalCost === "number" && Number.isFinite(r.totalCost))
  const knownPriced = priced.filter(knownRecipe)
  const valuation = valueInventory(data.inventory, data.ingredients, buildPackageContentLookup(data.ingredients))
  const invValue = valuation.totals[data.valuationMethod]
  const valuationLabel = t(("valuation_method_" + data.valuationMethod) as TranslationKey)
  const unknownValuations = valuation.lines.filter((l) => !Object.values(l.unitCosts).some((n) => typeof n === "number" && n > 0)).length
  const valuationNote = valuationLabel + (unknownValuations ? " · " + t("report_chart_inventory_partial") : "")
  const invDisplay = unknownValuations === valuation.lines.length && unknownValuations > 0 ? missing : value(invValue)

  if (selected.has("overview")) {
    metrics("overview", [
      [t("estadisticas_stat_recipes"), String(data.recipes.length)],
      [t("estadisticas_stat_ingredients"), String(realIngredients.length)],
      [t("estadisticas_stat_menus"), String(data.menus.length)],
      [t("estadisticas_stat_purchase_orders"), String(data.orders.length)],
      [t("estadisticas_stat_inventory_value"), invDisplay],
      [t("estadisticas_stat_low_critical_inventory"), String(data.inventory.filter((i) => i.status === "critical" || i.status === "low").length)],
      [t("estadisticas_stat_avg_cost_percent"), knownPriced.length ? pct(knownPriced.reduce((sum, r) => sum + unitCostPercent(r, r.unitPrice || 0, recipeServingCost(r)), 0) / knownPriced.length) : missing],
      [t("estadisticas_stat_avg_margin"), knownPriced.length ? value(knownPriced.reduce((sum, r) => sum + unitMarginAmount(r, r.unitPrice || 0, recipeServingCost(r)), 0) / knownPriced.length) : missing],
    ], current + " · " + valuationNote)
    highlight(last().rows.slice(0, 3).map((r) => [r[0],r[1]] as [string,string]).concat([[t("estadisticas_stat_inventory_value"), invDisplay]]))
  }
  if (selected.has("recipes")) {
    push("recipes", [t("finanzas_table_dish"), t("finanzas_table_unit_cost"), t("finanzas_table_price"), t("finanzas_table_margin"), t("finanzas_card_theoretical_food_cost")],
      priced.map((r) => [r.name, knownRecipe(r) ? value(recipeServingCost(r)) : missing, value(r.unitPrice || 0), knownRecipe(r) ? value(unitMarginAmount(r, r.unitPrice || 0, recipeServingCost(r))) : missing, knownRecipe(r) ? pct(unitCostPercent(r, r.unitPrice || 0, recipeServingCost(r))) : missing]))
    top(t("finanzas_card_theoretical_food_cost"), knownPriced.map((r) => point(r.name, unitCostPercent(r, r.unitPrice || 0, recipeServingCost(r)), pct)))
    // Margin per serving, not an actual period sales margin.
    top(t("finanzas_table_margin"), knownPriced.map((r) => point(r.name, unitMarginAmount(r, r.unitPrice || 0, recipeServingCost(r)))))
  }
  if (selected.has("inventory")) {
    const lines = new Map(valuation.lines.map((l) => [l.id, l]))
    push("inventory", [t("merma_col_ingredient"), t("report_export_quantity"), t("estadisticas_stat_inventory_value")],
      data.inventory.map((i) => [i.name, String(i.currentStock || 0) + " " + i.unit, (i.currentStock || 0) > 0 && !Object.values(lines.get(i.id)?.unitCosts ?? {}).some((n) => typeof n === "number" && n > 0) ? missing : value(lines.get(i.id)?.value[data.valuationMethod] || 0)]), current + " · " + valuationNote)
    top(t("estadisticas_stat_inventory_value"), valuation.lines.filter((l) => Object.keys(l.unitCosts).some((k) => l.unitCosts[k as ValuationMethod] !== undefined)).map((l) => point(l.name, l.value[data.valuationMethod])))
  }
  if (selected.has("stations")) {
    const summaries = data.stations.stations.map((station) => ({ station, ...stationSummary(station, data.inventory, (i) => i.stockCountedAt ? "counted" : "uncounted") }))
    push("stations", [t("report_export_name"), t("report_export_counted"), t("estadisticas_stat_inventory_value")],
      summaries.map((s) => [s.station.name, s.counted + " / " + s.total, value(stationValue(s.station, valuation.lines, data.valuationMethod))]), current + " · " + valuationNote + " · " + t("stats_stations_note"))
    const points = summaries.filter((s) => s.total > 0).map((s) => ({ label: s.station.name, amount: 100 * s.counted / s.total, display: s.counted + " / " + s.total }))
    top(t("report_export_counted"), points, "progress")
    // Stations share products: never add station value/progress as if each had separate stock.

  }
  const orders = data.orders.filter((o) => inPeriodDays(o.date || o.createdAt || "", range.from, range.to) && o.status !== "cancelled")
  if (selected.has("purchases")) {
    push("purchases", [t("prov_col_last_date"), t("prov_col_supplier"), t("report_export_order_total")],
      orders.map((o) => [formatDate(o.date || o.createdAt), o.supplier || missing, o.receiptCurrency&&o.receiptCurrency!==data.currency?missing:value(o.total || 0)]), period + " · " + t("report_export_purchases_note"))
    // Calendar-week buckets, clipped to the selected period. All detailed orders remain.
    const groups = new Map<string, number>()
    for (const o of orders) {
      if(o.receiptCurrency&&o.receiptCurrency!==data.currency)continue
      const day = localDayOf(o.date || o.createdAt!)
      const dow = new Date(day + "T12:00:00").getDay()
      const start = addDays(day, -(dow === 0 ? 6 : dow - 1))
      groups.set(start, (groups.get(start) || 0) + (o.total || 0))
    }
    const weeks = [...groups].sort(([a],[b]) => a.localeCompare(b))
    const recent = weeks.slice(-12)
    chart(t("report_chart_purchase_weeks"), recent.map(([start, amount]) => point(clipped(start, addDays(start, 6)), amount)), "bar", recent.length < weeks.length ? limited(recent.length, weeks.length) + " · " + t("report_chart_recent") : undefined)
  }
  if(selected.has("purchases")&&data.confirmedReceipts!==undefined){
    const pv=financialPurchaseValuation({orders:data.orders,receipts:data.confirmedReceipts,receiptReturns:data.confirmedReceiptReturns,currency:data.currency,inRange:date=>inPeriodDays(date,range.from,range.to)})
    push("purchases",[t("report_export_metric"),t("report_export_value")],receiptRows(pv),receiptNote(pv),t("receipt_finance_title"))
  }
  if (selected.has("suppliers") || selected.has("priceHistory") || selected.has("waste")) {
    const observations = collectPriceObservations({ ingredients: data.ingredients, orders: data.orders, snapshots: data.inventoryHistory, changes: data.changes })
    // Current catalogue prices are not historical purchase observations, even if recently edited.
    const dated = observations.filter((o) => o.source !== "current" && inPeriodDays(o.date, range.from, range.to))
    if (selected.has("suppliers")) {
      const suppliers = summarizeSuppliers(dated, orders, summarizeIngredients(dated))
      push("suppliers", [t("prov_col_supplier"), t("prov_col_ingredients"), t("prov_col_spend"), t("prov_col_times"), t("prov_col_last_purchase")],
        suppliers.map((s) => [s.supplier, String(s.ingredients), value(s.spend), String(s.orders), formatDate(s.lastDate) || missing]), period + " · " + t("report_export_purchases_note") + " · " + t("report_export_price_source"))
      top(t("prov_col_spend"), suppliers.map((s) => point(s.supplier, s.spend)))
    }
    if (selected.has("priceHistory")) {
      const rawHistory=collectPriceObservations({ ingredients: [], orders: data.orders, snapshots: data.inventoryHistory, changes: [] }).filter((o)=>inPeriodDays(o.date,range.from,range.to))
      push("priceHistory", [t("prov_col_last_date"), t("merma_col_ingredient"), t("prov_col_supplier"), t("prov_col_last_price")],
        rawHistory.map((o) => [formatDate(o.date), o.name, o.supplier || missing, formatUnitPrice(o.pricePerUnit) + "/" + o.unit]), period + " · " + t("report_export_price_source"))
      // A trend is only comparable when the product has a stable catalogue ID and
      // the recorded order unit matches its current catalogue unit. Do not mix
      // invoices, inventory package prices or name-only observations in a series.
      const byId = new Map(data.ingredients.map((ing) => [ing.id, ing]))
      const series = new Map<string, { name: string; unit: string; points: ReportChartPoint[] }>()
      for (const order of orders) for (const item of order.items ?? []) {
        const ing = item.ingredientId ? byId.get(item.ingredientId) : undefined
        if (!ing || !item.unit || item.unit !== ing.unit || !(item.costPerUnit > 0)) continue
        const day = localDayOf(order.date || order.createdAt!)
        const key = JSON.stringify([ing.id, item.unit])
        const curve = series.get(key) ?? { name: ing.name, unit: item.unit, points: [] }
        curve.points.push({ ...point(formatDate(day), item.costPerUnit, formatUnitPrice), x: new Date(day + "T12:00:00").getTime() })
        series.set(key, curve)
      }
      const eligible = [...series.values()].filter((s) => new Set(s.points.map((p) => p.x)).size >= 2).sort((a,b) => b.points.length - a.points.length || a.name.localeCompare(b.name))
      for (const curve of eligible.slice(0, 3)) {
        const points = [...curve.points].sort((a,b) => a.x! - b.x!).slice(-12)
        chart(curve.name + " / " + curve.unit, points, "line", [t("report_chart_price_basis"), eligible.length > 3 ? limited(3, eligible.length) : "", points.length < curve.points.length ? limited(points.length, curve.points.length) + " · " + t("report_chart_recent") : ""].filter(Boolean).join(" · "))
      }

    }
    if (selected.has("waste")) {
      const matchesUnit = (id: string | undefined, name: string, unit: string) => {
        const ing = data.ingredients.find((i) => i.id === id) ?? data.ingredients.find((i) => i.name.trim().toLowerCase()===name.trim().toLowerCase())
        return !!ing && !!unit && ing.unit===unit
      }
      const compatible = collectPriceObservations({ ingredients:data.ingredients, orders:data.orders.map((o)=>({...o,items:(o.items??[]).filter((i)=>matchesUnit(i.ingredientId,i.name,i.unit))})), snapshots:data.inventoryHistory.map((snap)=>({...snap,items:(snap.items??[]).filter((i)=>matchesUnit(i.id,i.name,i.unit))})), changes:[] })
      const m = mermaInsights(data.ingredients, compatible.filter((o) => o.date && localDayOf(o.date) <= today), new Date(today + "T23:59:59").getTime())
      push("waste", [t("merma_col_ingredient"), t("merma_col_percent"), t("merma_col_lost"), t("merma_col_month")],
        m.rows.map((r) => [r.name, pct(r.percent), r.purchasePrice > 0 ? value(r.lostPerPurchase) : missing, r.monthlyQuantity > 0 && r.purchasePrice > 0 ? value(r.monthlyCost) : missing]), current + " · " + t("merma_month_note") + " · " + t("report_export_price_source") + " · " + t("report_chart_price_basis"))
      top(t("merma_col_month"), m.rows.filter((r) => r.monthlyQuantity > 0 && r.purchasePrice > 0).map((r) => point(r.name, r.monthlyCost)))
    }
  }
  if (selected.has("forecast")) {
    const forecast = forecastSales(data.sales, today, { horizon: 7, weeks: 4 })
    push("forecast", [t("prov_col_last_date"), t("sales_history_kpi_revenue"), t("report_export_basis")],
      forecast.map((d) => [formatDate(d.day), d.basis.length ? value(d.revenue) : missing, String(d.basis.length)]), current + " · " + t("forecast_desc"))
    chart(t("forecast_title"), forecast.map((d) => point(formatDate(d.day), d.basis.length ? d.revenue : null)), "line", t("report_chart_forecast_basis"))
  }
  if (selected.has("staff")) {
    const labor = laborInRange(data.staff.shifts, range.from, range.to)
    const staff = new Map(data.staff.staff.map((s) => [s.id, s.name]))
    push("staff", [t("report_export_name"), t("labor_week_hours"), t("labor_week_cost")],
      labor.byStaff.map((s) => [staff.get(s.staffId) || missing, String(s.hours), value(s.cost)]), period + " · " + t("report_export_staff_note"))
    if (labor.shifts) {
      highlight([[t("labor_week_hours"), String(labor.hours)], [t("labor_week_cost"), value(labor.cost)], [t("report_chart_staff_people"), String(labor.byStaff.length)]])
      top(t("labor_week_hours"), labor.byStaff.map((s) => point(staff.get(s.staffId) || missing, s.hours, String)))
      top(t("labor_week_cost"), labor.byStaff.map((s) => point(staff.get(s.staffId) || missing, s.cost)))
    }
  }
  const filtered = reportSalesInRange(data.sales, range)
  const approximate = filtered.some((i) => i.lines.some((l) => !l.date))
  const salesNote = period + (approximate ? " · " + t("report_export_missing_dates") : "")
  const dishes = selected.has("dishes") || selected.has("finance") ? aggregateSalesByDish(filtered, data.sellables, data.menus) : []
  if (selected.has("sales")) {
    const periods = aggregateSalesByPeriod(filtered, data.sellables, data.menus, grouping)
    const totals = periodsTotals(periods)
    const table = periods.map((p) => {
      const start = p.startDate < range.from ? range.from : p.startDate
      const end = p.endDate > range.to ? range.to : p.endDate
      const knownCost = p.dishes.some((d) => d.linked)
      return [formatDate(start) + (end !== start ? " – " + formatDate(end) : ""), value(p.revenue), String(p.quantitySold), knownCost ? value(p.theoreticalCost) : missing, linkedContribution(p.dishes).netRevenue > 0 ? pct(p.contributionMarginPercent) : missing]
    })
    if (table.length) table.push([t("report_export_total"), value(totals.revenue), String(totals.quantitySold), periods.some((p) => p.dishes.some((d) => d.linked)) ? value(totals.theoreticalCost) : missing, linkedContribution(periods.flatMap((p) => p.dishes)).netRevenue > 0 ? pct(totals.marginPercent) : missing])
    push("sales", [t("sales_history_range_label"), t("sales_history_kpi_revenue"), t("report_export_quantity"), t("finanzas_table_total_cost"), t("finanzas_table_margin_percent")],
      table, salesNote + " · " + t("report_export_linked_only"), t("report_chart_sales_detail") + " · " + t(("sales_history_gran_" + grouping) as TranslationKey))
    if (periods.length) {
      const all = periods.flatMap((p) => p.dishes)
      const linked = linkedContribution(all)
      const linkedKnown = all.some((d) => d.linked)
      if (!full) out[out.length - 1].highlights = [
        { label: t("finanzas_pnl_sales"), value: value(all.reduce((sum, d) => sum + d.revenue - (d.tax || 0), 0)) },
        { label: t("finanzas_table_total_cost"), value: linkedKnown ? value(linked.theoreticalCost) : missing },
        { label: t("finanzas_pnl_commission"), value: linkedKnown ? value(linked.commission) : missing },
        { label: t("finanzas_card_contribution_margin"), value: linkedKnown ? value(linked.contributionMargin) : missing },
      ]
      const ordered = [...periods].reverse()
      if (!full || !selected.has("overview")) chart(t("sales_history_kpi_revenue"), ordered.slice(-12).map((p) => point(clipped(p.startDate, p.endDate), p.revenue)), "bar", periods.length > 12 ? limited(12, periods.length) + " · " + t("report_chart_recent") : undefined)

    }
  }
  if (selected.has("dishes")) {
    push("dishes", [t("finanzas_table_dish"), t("report_export_quantity"), t("sales_history_kpi_revenue"), t("finanzas_table_total_cost"), t("finanzas_table_margin")],
      dishes.map((d) => [d.name, String(d.quantitySold), value(d.revenue), d.linked ? value(d.theoreticalCost) : missing, d.linked ? value(d.contributionMargin) : missing]), salesNote + " · " + t("report_export_linked_only"))
    if (!full) top(t("sales_history_kpi_revenue"), dishes.map((d) => point(d.name, d.revenue)))
    if (!full) top(t("finanzas_table_margin"), dishes.filter((d) => d.linked).map((d) => point(d.name,d.contributionMargin)))
  }
  if (selected.has("tickets")) {
    const s = summarizeTickets(data.sales, range)
    metrics("tickets", s.tickets ? [
      [t("ventas_kpi_tickets"), String(s.tickets)],
      [t("ventas_guests_label"), String(s.guests)],
      [t("ventas_avg_ticket"), value(s.avgTicket)],
      [t("ventas_kpi_per_guest"), s.perGuest === null ? missing : value(s.perGuest)],
      [t("ventas_tips_total"), value(s.tips)],
      [t("ventas_kpi_discounts"), value(s.discounts)],
    ] : [], period)
    if (s.tickets) highlight(last().rows.slice(0,4).map((r) => [r[0],r[1]] as [string,string]))
    if (s.byChannel.length) {
      push("tickets", [t("report_export_name"), t("ventas_kpi_tickets"), t("sales_history_kpi_revenue")],
      s.byChannel.map((row) => [channelLabel(row.key as SalesChannel, t as (key: string) => string, null, row.name), String(row.tickets), value(row.revenue)]), period, t("report_export_sales_channels"))
      top(t("report_export_sales_channels"), s.byChannel.map((row) => point(channelLabel(row.key as SalesChannel, t as (key: string) => string, null, row.name), row.revenue)))
    }
  }
  if (selected.has("cash")) {
    const s = summarizeCashUps(data.sales.filter((i) => inPeriodDays(i.periodStart || i.importedAt, range.from, range.to)))
    metrics("cash", s.daysWithSales ? [
      [t("cashup_kpi_closed"), s.closed + " / " + s.daysWithSales],
      [t("cashup_kpi_balanced"), String(s.balanced)],
      [t("cashup_kpi_short"), value(-s.shortTotal)],
      [t("cashup_kpi_over"), value(s.overTotal)],
    ] : [], period)
    if (s.daysWithSales) {
      if (!full) chart(t("cashup_summary_title"), [point(t("cashup_kpi_closed"), s.closed, String), point(t("cashup_kpi_balanced"), s.balanced, String)])
      if (s.closed) chart(t("report_chart_cash_difference"), [point(t("cashup_kpi_short"), s.shortTotal), point(t("cashup_kpi_over"), s.overTotal)])
    }
  }
  if (selected.has("finance")) {
    const linked = linkedContribution(dishes)
    const coverage = salesCoverage(dishes)
    const net = dishes.reduce((sum, d) => sum + d.revenue - (d.tax || 0), 0)
    const cogs = computeCOGS({ snapshots: data.inventoryHistory, purchaseOrders: data.orders, periodStart: range.from, periodEnd: range.to, currentInventoryValue: invValue, confirmedReceipts:data.confirmedReceipts,confirmedReceiptReturns:data.confirmedReceiptReturns,currency:data.currency,valuationMethod: data.valuationMethod })
    const labor = laborCostForFinance(data.staff.shifts, range.from, range.to, prorateMonthlyExpense(data.expenses?.laborCosts || 0, range.from, range.to))
    const pnl = buildSimplifiedPnL({ revenue: net, cogs: cogs.cogs, expenses: data.expenses, periodStart: range.from, periodEnd: range.to, ...(labor.fromShifts ? { laborCostOverride: labor.cost } : {}), commission: linked.commission })
    const theoretical = linked.netRevenue > 0 ? linked.theoreticalCost / linked.netRevenue * 100 : 0
    const real = net > 0 ? cogs.cogs / net * 100 : 0
    // The existing finance computation uses the first and last count in the
    // period. Only present it as actual when those are global, dated opening
    // and closing observations with known line prices; station/purchase counts
    // and incomplete periods must not masquerade as real COGS.
    const counts = data.inventoryHistory.filter((s) => inPeriodDays(s.date,range.from,range.to)).sort((a,b) => new Date(a.date).getTime()-new Date(b.date).getTime())
    const opening=counts[0], closing=counts.at(-1)
    const validCount = (s: InventorySnapshot | undefined, type: "initial"|"final", day: string) => !!s && s.type===type && !s.stationId && s.division==="Inventario Global" && localDayOf(s.date)===day
      && !!s.items?.length && s.items.every((i) => i.quantity <= 0 || (i.priceAtDate ?? i.price) > 0 || (data.valuationMethod !== "last_purchase" && Object.values(i.unitCosts ?? {}).some((n) => typeof n==="number"&&n>0)))
    const openingIds = new Set(opening?.items?.map((i) => i.id) ?? [])
    const closingIds = new Set(closing?.items?.map((i) => i.id) ?? [])
    // Known coverage only; old snapshots cannot prove completeness for historical
    // products no longer recorded. Be conservative about new/missing products.
    const comparableCoverage = openingIds.size>0 && openingIds.size===opening?.items?.length && closingIds.size===closing?.items?.length
      && openingIds.size===closingIds.size && [...openingIds].every((id) => closingIds.has(id))
      && data.inventory.every((i) => openingIds.has(i.id) && closingIds.has(i.id))
    const realReady = cogs.hasFullData && dishes.length>0 && comparableCoverage && validCount(opening,"initial",range.from) && validCount(closing,"final",range.to)
    const profitReady = realReady && !!data.expenses && coverage.unlinkedCount===0
    const pnlNote = t("report_chart_pnl_estimate") + (!realReady ? " · " + (cogs.purchaseValuation&&!cogs.purchaseValuation.complete?t("receipt_finance_incomplete"):t("report_chart_counts_required")) : "") + (!data.expenses ? " · " + t("report_chart_expenses_missing") : "")
    if(cogs.purchaseValuation&&data.confirmedReceipts!==undefined&&!selected.has("purchases")){
      push("finance",[t("report_export_metric"),t("report_export_value")],receiptRows(cogs.purchaseValuation),receiptNote(cogs.purchaseValuation),t("receipt_finance_title"))
    }
    const expense = (n: number) => data.expenses ? value(n) : missing
    const profit = profitReady ? value(pnl.netProfit) : missing
    const known = (n: number) => realReady ? value(n) : missing
    const realPct = (n: number) => realReady && net > 0 ? pct(n) : missing
    metrics("finance", dishes.length ? [
      [t("finanzas_pnl_sales"), value(pnl.revenue)],
      [t("finanzas_pnl_cogs"), known(pnl.cogs)],
      [t("finanzas_card_real_food_cost"), realPct(real)],
      [t("finanzas_card_theoretical_food_cost"), linked.netRevenue > 0 ? pct(theoretical) : missing],
      [t("finanzas_card_contribution_margin"), linked.netRevenue > 0 ? value(linked.contributionMargin) : missing],
      [t("finanzas_card_prime_cost"), labor.fromShifts || data.expenses ? realPct(computePrimeCost(cogs.cogs, labor.cost, net).primeCostPercent) : missing],
      [t("finanzas_pnl_labor_cost"), labor.fromShifts || data.expenses ? value(pnl.laborCost) : missing],
      [t("finanzas_pnl_commission"), linked.netRevenue > 0 ? value(pnl.commission) : missing],
      [t("finanzas_pnl_rent"), expense(pnl.rent)],
      [t("finanzas_pnl_utilities"), expense(pnl.utilities)],
      [t("finanzas_pnl_operational_costs"), expense(pnl.operationalCosts)],
      [t("finanzas_pnl_marketing"), expense(pnl.marketing)],
      [t("finanzas_pnl_other_expenses"), expense(pnl.otherExpenses)],
      [t("report_export_net_profit"), profit],
    ] : [], salesNote + " · " + valuationLabel + " · " + t("finanzas_pnl_desc") + " · " + pnlNote + (coverage.unlinkedCount ? " · " + t("report_export_linked_only") : ""))
    if (dishes.length) {
      highlight([
        [t("finanzas_card_real_food_cost"), realPct(real)],
        [t("finanzas_card_theoretical_food_cost"), linked.netRevenue > 0 ? pct(theoretical) : missing],
        [t("finanzas_card_prime_cost"), labor.fromShifts || data.expenses ? realPct(computePrimeCost(cogs.cogs,labor.cost,net).primeCostPercent) : missing],
        [t("report_export_net_profit"), profit],
      ])
      const composition = [
        point(t("finanzas_pnl_cogs"), pnl.cogs), point(t("finanzas_pnl_labor_cost"),pnl.laborCost),
        point(t("report_chart_finance_other"), pnl.totalExpenses - pnl.cogs - pnl.laborCost),
        point(t("report_export_net_profit"),pnl.netProfit),
      ]
      // No misleading pie/stack when cost coverage is incomplete, sales are non-positive,
      // losses/signed components are present or components do not reconcile.
      if (profitReady && pnl.revenue > 0 && composition.every((p) => p.amount !== null && p.amount >= 0)
          && Math.abs(composition.reduce((sum,p) => sum + p.amount!,0) - pnl.revenue) < 0.01) {
        chart(t("report_chart_composition"), composition, "composition",t("finanzas_pnl_desc"))
      }
      if (full && selected.has("overview")) {
        const rows: [string, string][] = [
          [t("finanzas_pnl_sales"), value(pnl.revenue)],
          [t("finanzas_pnl_cogs"), known(pnl.cogs)],
          [t("report_export_net_profit"), profit],
          [t("finanzas_table_margin_percent"), profitReady && pnl.revenue > 0 ? pct(pnl.netProfitPercent) : missing],
        ]
        out.unshift({ group: 0, groupTitle: t(REPORT_GROUPS[0]), title: t("report_export_period"), note: salesNote + " · " + pnlNote, columns: [], rows: [], summaryOnly: true, highlights: rows.map(([label,value]) => ({label,value})) })
      }
    }
  }
  if(selected.has("serviceTiming")){
    const groups=buildServiceTimingReport(data.serviceTimingCards??[],range)
    const note=period+" · "+t("service_timing_note")
    const headers=[t("report_export_metric"),t("service_timing_samples"),...(["mean","median","p90"] as const).map(x=>t(`service_timing_${x}`)+" ("+t("service_timing_minutes")+")"),t("service_timing_outliers")]
    if(!groups.length)push("serviceTiming",headers,[],period+" · "+(data.serviceTimingCards?t("service_timing_no_data"):t("service_timing_load_error")))
    groups.forEach((g,index)=>{
      const prefix=title("serviceTiming")+" "+(index+1)+" · "+t(timingModeLabel(g.mode))+" · "+timingContextLabel(g,t)
      push("serviceTiming",headers,TIMING_METRICS.map(m=>{const x=g.stats[m];return [t(timingMetricLabel(m)),String(x.count),timingMinutes(x.mean),timingMinutes(x.median),timingMinutes(x.p90),timingMinutes(x.outliers)]}),note+" · "+t("service_timing_card_count")+": "+g.cardCount,prefix)
      for(const [label,rows] of [["service_timing_dishes",g.dishes],["service_timing_stations",g.stations]] as const)if(rows.length)push("serviceTiming",[t(label),t("service_timing_prep")+" · "+t("service_timing_median"),t("service_timing_samples"),t("service_timing_pass")+" · "+t("service_timing_median"),t("service_timing_samples")],rows.map(r=>[r.label||"—",timingMinutes(r.stats.prep.median),String(r.stats.prep.count),timingMinutes(r.stats.pass.median),String(r.stats.pass.count)]),note,prefix+" · "+t(label))
      const weeks=g.weeks.filter(w=>w.fired)
      if(weeks.length){
        push("serviceTiming",[t("service_timing_week_of"),t("service_timing_prep")+" · "+t("service_timing_median"),t("service_timing_samples"),t("service_timing_pass")+" · "+t("service_timing_median"),t("service_timing_samples"),t("service_timing_fired")],weeks.map(w=>[timingWeekLabel(w.date),timingMinutes(w.prep.median),String(w.prep.count),timingMinutes(w.pass.median),String(w.pass.count),String(w.fired)]),note,prefix+" · "+t("service_timing_weeks"))
        const recent=weeks.slice(-12),chartNote=recent.length<weeks.length?limited(recent.length,weeks.length):undefined
        for(const m of ["prep","pass"] as const)chart(t(timingMetricLabel(m))+" · "+t("service_timing_median"),recent.map(w=>point(timingWeekLabel(w.date),w[m].median,n=>timingMinutes(n)+" "+t("service_timing_minutes"))),"bar",chartNote)
      }
      if(g.days.length){
        push("serviceTiming",[t("service_timing_day_load"),t("service_timing_fired")],g.days.map(d=>[timingWeekLabel(d.date),String(d.fired)]),period,prefix+" · "+t("service_timing_day_load"))
        const recent=g.days.slice(-14);chart(t("service_timing_day_load"),recent.map(d=>point(timingWeekLabel(d.date),d.fired,String)),"bar",recent.length<g.days.length?limited(recent.length,g.days.length):undefined)
      }
      if(g.hours.length){
        push("serviceTiming",[t("service_timing_hour_load"),t("service_timing_fired")],g.hours.map(h=>[String(h.hour).padStart(2,"0")+":00",String(h.fired)]),period+" · "+t("service_timing_hour_note")+": "+Intl.DateTimeFormat().resolvedOptions().timeZone,prefix+" · "+t("service_timing_hour_load"))
        chart(t("service_timing_hour_load"),g.hours.map(h=>point(String(h.hour).padStart(2,"0")+":00",h.fired,String)))
      }
    })
  }
  if (full) {
    // Six approved chapter groups; never add period sales to a scope that did not select sales.
    if (selected.has("overview") && selected.has("sales")) {
      const weekly = aggregateSalesByPeriod(filtered, data.sellables, data.menus, "week").reverse()
      if (weekly.length) {
        const points = weekly.slice(-12).map((p) => point(clipped(p.startDate,p.endDate),p.revenue))
        const summary: ReportTable = { group: 0, groupTitle: t(REPORT_GROUPS[0]), title: t("report_chart_sales_weeks"), note: salesNote, columns: [], rows: [], summaryOnly: true, charts: [{kind:"bar", title:t("sales_history_kpi_revenue"),points, note: weekly.length > 12 ? limited(12,weekly.length) + " · " + t("report_chart_recent") : undefined}] }
        const idx = out.findIndex((tb) => tb.group === 0 && !tb.summaryOnly)
        out.splice(idx < 0 ? 0 : idx, 0, summary)
      }
    }
    const order: ReportSectionId[] = ["overview","tickets","dishes","sales","recipes","inventory","stations","serviceTiming","purchases","suppliers","priceHistory","waste","staff","forecast","finance","cash"]
    return out.sort((a,b) => (a.group ?? 0) - (b.group ?? 0) || (a.group===0 ? 0 : order.indexOf(a.section!) - order.indexOf(b.section!)))
  }
  return out
}
