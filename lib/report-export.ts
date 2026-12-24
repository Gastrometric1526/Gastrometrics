/** Custom report sections, with explicit distinction between period and current-state data. */
import { formatDate, toIsoDate, inPeriodDays } from "@/lib/date-format"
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
export function allowedReportOptions(access: { finance: boolean; staff: boolean; cash: boolean }) {
  return REPORT_OPTIONS.filter(({ id }) =>
    id === "staff" ? access.staff :
    id === "cash" ? access.finance && access.cash :
    ["sales", "dishes", "tickets", "finance"].includes(id) ? access.finance : true,
  )
}
type T = (key: TranslationKey) => string
export interface ReportTable {
  title: string
  note?: string
  columns: string[]
  rows: string[][]
  highlights?: { label: string; value: string }[]
  chart?: { label: string; amount: number; display: string }[]
}
export interface ReportData {
  recipes: Recipe[]
  sellables: Recipe[]
  ingredients: Ingredient[]
  menus: Menu[]
  inventory: InventoryItem[]
  inventoryHistory: InventorySnapshot[]
  orders: PurchaseOrder[]
  sales: SalesImport[]
  changes: PriceChangeLike[]
  stations: StationsDoc
  staff: StaffSchedule
  expenses?: BusinessExpenses
  valuationMethod: ValuationMethod
}

export function buildReportTables(data: ReportData, selection: readonly ReportSectionId[], range: ReportRange, grouping: SalesGranularity, t: T, today = toIsoDate(new Date())): ReportTable[] {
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
    out.push({ title: customTitle, columns, rows, note })
  }
  const metrics = (id: ReportSectionId, rows: [string, string][], note?: string) =>
    push(id, [t("report_export_metric"), t("report_export_value")], rows, note)

  const realIngredients = data.ingredients.filter((i) => i.category !== SUBRECIPE_CLASSIFICATION)
  const priced = data.recipes.filter((r) => !r.isSubRecipe && r.classification !== SUBRECIPE_CLASSIFICATION && (r.unitPrice || 0) > 0 && (r.costPerServing || 0) >= 0)
  const valuation = valueInventory(data.inventory, data.ingredients, buildPackageContentLookup(data.ingredients))
  const invValue = valuation.totals[data.valuationMethod]
  const valuationLabel = t(("valuation_method_" + data.valuationMethod) as TranslationKey)

  if (selected.has("overview")) {
    metrics("overview", [
      [t("estadisticas_stat_recipes"), String(data.recipes.length)],
      [t("estadisticas_stat_ingredients"), String(realIngredients.length)],
      [t("estadisticas_stat_menus"), String(data.menus.length)],
      [t("estadisticas_stat_purchase_orders"), String(data.orders.length)],
      [t("estadisticas_stat_inventory_value"), value(invValue)],
      [t("estadisticas_stat_low_critical_inventory"), String(data.inventory.filter((i) => i.status === "critical" || i.status === "low").length)],
      [t("estadisticas_stat_avg_cost_percent"), priced.length ? pct(priced.reduce((sum, r) => sum + unitCostPercent(r, r.unitPrice || 0, recipeServingCost(r)), 0) / priced.length) : missing],
      [t("estadisticas_stat_avg_margin"), priced.length ? value(priced.reduce((sum, r) => sum + unitMarginAmount(r, r.unitPrice || 0, recipeServingCost(r)), 0) / priced.length) : missing],
    ], current + " · " + valuationLabel)
  }
  if (selected.has("recipes")) {
    push("recipes", [t("finanzas_table_dish"), t("finanzas_table_unit_cost"), t("finanzas_table_price"), t("finanzas_table_margin"), t("finanzas_card_theoretical_food_cost")],
      priced.map((r) => [r.name, value(recipeServingCost(r)), value(r.unitPrice || 0), value(unitMarginAmount(r, r.unitPrice || 0, recipeServingCost(r))), pct(unitCostPercent(r, r.unitPrice || 0, recipeServingCost(r)))]))
  }
  if (selected.has("inventory")) {
    const lines = new Map(valuation.lines.map((l) => [l.id, l]))
    push("inventory", [t("merma_col_ingredient"), t("report_export_quantity"), t("estadisticas_stat_inventory_value")],
      data.inventory.map((i) => [i.name, String(i.currentStock || 0) + " " + i.unit, value(lines.get(i.id)?.value[data.valuationMethod] || 0)]), current + " · " + valuationLabel)
  }
  if (selected.has("stations")) {
    push("stations", [t("report_export_name"), t("report_export_counted"), t("estadisticas_stat_inventory_value")],
      data.stations.stations.map((station) => {
        const s = stationSummary(station, data.inventory, (i) => i.stockCountedAt ? "counted" : "uncounted")
        return [station.name, s.counted + " / " + s.total, value(stationValue(station, valuation.lines, data.valuationMethod))]
      }), current + " · " + valuationLabel + " · " + t("stats_stations_note"))
  }
  const orders = data.orders.filter((o) => inPeriodDays(o.date || o.createdAt || "", range.from, range.to) && o.status !== "cancelled")
  if (selected.has("purchases")) {
    push("purchases", [t("prov_col_last_date"), t("prov_col_supplier"), t("report_export_order_total")],
      orders.map((o) => [formatDate(o.date || o.createdAt), o.supplier || missing, value(o.total || 0)]), period + " · " + t("report_export_purchases_note"))
  }
  if (selected.has("suppliers") || selected.has("priceHistory") || selected.has("waste")) {
    const observations = collectPriceObservations({ ingredients: data.ingredients, orders: data.orders, snapshots: data.inventoryHistory, changes: data.changes })
    // Current catalogue prices are not historical purchase observations, even if recently edited.
    const dated = observations.filter((o) => o.source !== "current" && inPeriodDays(o.date, range.from, range.to))
    if (selected.has("suppliers")) {
      const suppliers = summarizeSuppliers(dated, orders, summarizeIngredients(dated))
      push("suppliers", [t("prov_col_supplier"), t("prov_col_ingredients"), t("prov_col_spend"), t("prov_col_times"), t("prov_col_last_purchase")],
        suppliers.map((s) => [s.supplier, String(s.ingredients), value(s.spend), String(s.orders), formatDate(s.lastDate) || missing]), period + " · " + t("report_export_purchases_note") + " · " + t("report_export_price_source"))
    }
    if (selected.has("priceHistory")) {
      push("priceHistory", [t("prov_col_last_date"), t("merma_col_ingredient"), t("prov_col_supplier"), t("prov_col_last_price")],
        dated.map((o) => [formatDate(o.date), o.name, o.supplier || missing, formatUnitPrice(o.pricePerUnit) + "/" + o.unit]), period + " · " + t("report_export_price_source"))
    }
    if (selected.has("waste")) {
      const m = mermaInsights(data.ingredients, observations)
      push("waste", [t("merma_col_ingredient"), t("merma_col_percent"), t("merma_col_lost"), t("merma_col_month")],
        m.rows.map((r) => [r.name, pct(r.percent), value(r.lostPerPurchase), r.monthlyQuantity > 0 ? value(r.monthlyCost) : missing]), current + " · " + t("merma_month_note") + " · " + t("report_export_price_source"))
    }
  }
  if (selected.has("forecast")) {
    const forecast = forecastSales(data.sales, today, { horizon: 7, weeks: 4 })
    push("forecast", [t("prov_col_last_date"), t("sales_history_kpi_revenue"), t("report_export_basis")],
      forecast.map((d) => [formatDate(d.day), d.basis.length ? value(d.revenue) : missing, String(d.basis.length)]), current + " · " + t("forecast_desc"))
  }
  if (selected.has("staff")) {
    const labor = laborInRange(data.staff.shifts, range.from, range.to)
    const staff = new Map(data.staff.staff.map((s) => [s.id, s.name]))
    push("staff", [t("report_export_name"), t("labor_week_hours"), t("labor_week_cost")],
      labor.byStaff.map((s) => [staff.get(s.staffId) || missing, String(s.hours), value(s.cost)]), period + " · " + t("report_export_staff_note"))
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
      table, salesNote + " · " + t("report_export_linked_only"))
    if (periods.length) {
      const all = periods.flatMap((p) => p.dishes)
      const linked = linkedContribution(all)
      const linkedKnown = all.some((d) => d.linked)
      out[out.length - 1].highlights = [
        { label: t("finanzas_pnl_sales"), value: value(all.reduce((sum, d) => sum + d.revenue - (d.tax || 0), 0)) },
        { label: t("finanzas_table_total_cost"), value: linkedKnown ? value(linked.theoreticalCost) : missing },
        { label: t("finanzas_pnl_commission"), value: linkedKnown ? value(linked.commission) : missing },
        { label: t("finanzas_card_contribution_margin"), value: linkedKnown ? value(linked.contributionMargin) : missing },
      ]
      if (periods.length <= 12 && periods.every((p) => p.revenue >= 0)) {
        out[out.length - 1].chart = periods.map((p, i) => ({ label: table[i][0], amount: p.revenue, display: value(p.revenue) }))
      }
    }
  }
  if (selected.has("dishes")) {
    push("dishes", [t("finanzas_table_dish"), t("report_export_quantity"), t("sales_history_kpi_revenue"), t("finanzas_table_total_cost"), t("finanzas_table_margin")],
      dishes.map((d) => [d.name, String(d.quantitySold), value(d.revenue), d.linked ? value(d.theoreticalCost) : missing, d.linked ? value(d.contributionMargin) : missing]), salesNote + " · " + t("report_export_linked_only"))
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
    if (s.byChannel.length) push("tickets", [t("report_export_name"), t("ventas_kpi_tickets"), t("sales_history_kpi_revenue")],
      s.byChannel.map((row) => [channelLabel(row.key as SalesChannel, t as (key: string) => string, null, row.name), String(row.tickets), value(row.revenue)]), period, t("report_export_sales_channels"))
  }
  if (selected.has("cash")) {
    const s = summarizeCashUps(data.sales.filter((i) => inPeriodDays(i.periodStart || i.importedAt, range.from, range.to)))
    metrics("cash", s.daysWithSales ? [
      [t("cashup_kpi_closed"), s.closed + " / " + s.daysWithSales],
      [t("cashup_kpi_balanced"), String(s.balanced)],
      [t("cashup_kpi_short"), value(-s.shortTotal)],
      [t("cashup_kpi_over"), value(s.overTotal)],
    ] : [], period)
  }
  if (selected.has("finance")) {
    const linked = linkedContribution(dishes)
    const coverage = salesCoverage(dishes)
    const net = dishes.reduce((sum, d) => sum + d.revenue - (d.tax || 0), 0)
    const cogs = computeCOGS({ snapshots: data.inventoryHistory, purchaseOrders: data.orders, periodStart: range.from, periodEnd: range.to, currentInventoryValue: invValue, valuationMethod: data.valuationMethod })
    const labor = laborCostForFinance(data.staff.shifts, range.from, range.to, prorateMonthlyExpense(data.expenses?.laborCosts || 0, range.from, range.to))
    const pnl = buildSimplifiedPnL({ revenue: net, cogs: cogs.cogs, expenses: data.expenses, periodStart: range.from, periodEnd: range.to, ...(labor.fromShifts ? { laborCostOverride: labor.cost } : {}), commission: linked.commission })
    const theoretical = linked.netRevenue > 0 ? linked.theoreticalCost / linked.netRevenue * 100 : 0
    const real = net > 0 ? cogs.cogs / net * 100 : 0
    const realReady = cogs.hasFullData && dishes.length > 0
    const known = (n: number) => realReady ? value(n) : missing
    const realPct = (n: number) => realReady && net > 0 ? pct(n) : missing
    metrics("finance", dishes.length ? [
      [t("finanzas_pnl_sales"), value(pnl.revenue)],
      [t("finanzas_pnl_cogs"), known(pnl.cogs)],
      [t("finanzas_card_real_food_cost"), realPct(real)],
      [t("finanzas_card_theoretical_food_cost"), linked.netRevenue > 0 ? pct(theoretical) : missing],
      [t("finanzas_card_contribution_margin"), linked.netRevenue > 0 ? value(linked.contributionMargin) : missing],
      [t("finanzas_card_prime_cost"), realPct(computePrimeCost(cogs.cogs, labor.cost, net).primeCostPercent)],
      [t("finanzas_pnl_labor_cost"), value(pnl.laborCost)],
      [t("finanzas_pnl_commission"), value(pnl.commission)],
      [t("finanzas_pnl_rent"), value(pnl.rent)],
      [t("finanzas_pnl_utilities"), value(pnl.utilities)],
      [t("finanzas_pnl_operational_costs"), value(pnl.operationalCosts)],
      [t("finanzas_pnl_marketing"), value(pnl.marketing)],
      [t("finanzas_pnl_other_expenses"), value(pnl.otherExpenses)],
      [t("report_export_net_profit"), known(pnl.netProfit)],
    ] : [], salesNote + " · " + valuationLabel + " · " + t("finanzas_pnl_desc") + (!realReady ? " · " + t("finanzas_needs_counts") : "") + (coverage.unlinkedCount ? " · " + t("report_export_linked_only") : ""))
  }
  return out
}
