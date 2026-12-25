"use client"

import { useConfirmedReceiptsForFinance } from "@/lib/storage/confirmed-receipts"
import { breakEvenFromPeriod } from "@/lib/break-even"
import { laborCostForFinance, laborShiftCoverage } from "@/lib/labor"
import { useStaffSchedule } from "@/lib/staff-schedule-store"
import { guestTicketDishes, summarizeTickets } from "@/lib/manual-sales"
import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { InfoHint } from "@/components/info-hint"
import { GastrometricsLogo } from "@/components/gastrometrics-logo"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, ResponsiveContainer, Tooltip } from "recharts"
import {
  UploadCloud,
  Trash2,
  Sparkles,
  Beef,
  Puzzle,
  Dog,
  AlertTriangle,
  Calculator,
} from "lucide-react"
import { formatCurrency, getCurrentCurrencyCode } from "@/lib/currency"
import { ensureSellablesLoaded, getSellableRecipes, useSellableRecipes, useProductsLoaded } from "@/lib/storage/products"
import { getMenus, ensureMenusLoaded, useMenus } from "@/lib/menus"
import { useIngredients } from "@/lib/storage/ingredients"
import {
  useInventoryHistory,
  useInventoryHistoryLoaded,
  useInventory,
  ensureInventoryHistoryLoaded,
} from "@/lib/storage/inventory"
import { usePurchaseOrders } from "@/lib/storage/purchase-orders"
import { useAllBusinesses, useBusinessesLoaded, refreshBusinesses } from "@/lib/storage/businesses"
import { getSalesImports, deleteSalesImport, ensureSalesImportsLoaded, useSalesImports } from "@/lib/storage/sales-imports"
import {
  aggregateSalesByDish,
  classifyMenuEngineering,
  menuEngineeringThresholds,
  computeCOGS,
  linkedContribution,
  salesCoverage,
  computePrimeCost,
  prorateMonthlyExpense,
  computeInventoryTurnover,
  computeVariance,
  buildSimplifiedPnL,
  computeSupplierPriceVariance,
  type MenuEngineeringClass,
} from "@/lib/sales-analytics"
import { ownBusinesses } from "@/lib/business-report"
import { YourBusinessesReport } from "@/components/your-businesses-report"
import { POSSalesImportDialog } from "@/components/pos-sales-import-dialog"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useToast } from "@/hooks/use-toast"
import { FinanzasCalculationDialog } from "@/components/finanzas-calculation-dialog"
import { SalesHistoryBreakdown } from "@/components/sales-history-breakdown"
import { CalcHelp } from "@/components/calc-help"
import { taxBreakdown } from "@/lib/tax"
import { useLanguage } from "@/contexts/language-context"
import { salesImportDisplayName } from "@/lib/sales-import-labels"
import type { SalesImport } from "@/types/sales-import"
import type { Recipe } from "@/types/recipe"
import type { Menu } from "@/lib/types/menus"
import { computeCOGSByArea, filterDishesByArea, splitBarByKind, splitSalesByArea, type SalesArea } from "@/lib/bar-analytics"
import { BAR_CLASSIFICATIONS } from "@/lib/beverage"
import { getClassificationLabel } from "@/lib/classification-labels"
import { formatDate, formatDateTime, toIsoDate } from "@/lib/date-format"
import { TableSalesInsights } from "@/components/table-sales-insights"
import { CashUpSummaryCard } from "@/components/cash-up-summary"
import { useFeatureAccess } from "@/lib/plan-access"
import { useAuth } from "@/contexts/auth-context"
import { valueInventory } from "@/lib/inventory-valuation"
import { useValuationMethod } from "@/lib/inventory-valuation-setting"
import { buildPackageContentLookup } from "@/lib/inventory-value"
import { useRouter } from "next/navigation"
import { DishTypeSalesCard } from "@/components/dish-type-sales-card"

export function EstadisticasFinanzasTab({ businessId }: { businessId: string }) {
  // Turnos del horario del personal (docs/323): con turnos en el período, el personal sale de ahí.
  const { schedule: staffSchedule } = useStaffSchedule(businessId)
  const router = useRouter()
  const canCashUp = useFeatureAccess("cash_up")
  const { t, language } = useLanguage()
  const { toast } = useToast()

  const classificationMeta: Record<MenuEngineeringClass, { label: string; icon: any; color: string; desc: string }> = {
    estrella: {
      label: t("finanzas_class_estrella_label"),
      icon: Sparkles,
      color: "text-chart-1",
      desc: t("finanzas_class_estrella_desc"),
    },
    vaca: {
      label: t("finanzas_class_vaca_label"),
      icon: Beef,
      color: "text-chart-4",
      desc: t("finanzas_class_vaca_desc"),
    },
    puzzle: {
      label: t("finanzas_class_puzzle_label"),
      icon: Puzzle,
      color: "text-chart-2",
      desc: t("finanzas_class_puzzle_desc"),
    },
    perro: {
      label: t("finanzas_class_perro_label"),
      icon: Dog,
      color: "text-chart-3",
      desc: t("finanzas_class_perro_desc"),
    },
  }

  const [isImportOpen, setIsImportOpen] = useState(false)
  const [isCalcInfoOpen, setIsCalcInfoOpen] = useState(false)
  const salesImports = useSalesImports(businessId)
  const recipes = useSellableRecipes(businessId)
  const menus = useMenus(businessId)
  const ingredients = useIngredients(businessId)
  const purchaseOrders = usePurchaseOrders(businessId)
  const inventory = useInventory(businessId)
  const inventoryHistory = useInventoryHistory(businessId)
  const productsReady = useProductsLoaded(businessId)
  const historyReady = useInventoryHistoryLoaded(businessId)
  const businessesReady = useBusinessesLoaded()
  const financialDataLoading = !(productsReady && historyReady && businessesReady)
  const [financeTimedOut, setFinanceTimedOut] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  useEffect(() => {
    setFinanceTimedOut(false)
    if (!financialDataLoading) return
    const timer = setTimeout(() => setFinanceTimedOut(true), 15_000)
    return () => clearTimeout(timer)
  }, [financialDataLoading, refreshKey])
  const retryFinance = () => {
    setRefreshKey(k => k + 1)
    void Promise.all([ensureSellablesLoaded(businessId), ensureInventoryHistoryLoaded(businessId), refreshBusinesses()])
  }
  const { user: authUser } = useAuth()
  const businesses = useAllBusinesses()
  const [valuationMethod] = useValuationMethod(businessId, authUser?.user_metadata as Record<string, unknown> | undefined)
  const currentInventoryValue = useMemo(
    () => valueInventory(inventory, ingredients, buildPackageContentLookup(ingredients)).totals[valuationMethod],
    [inventory, ingredients, valuationMethod],
  )
  const business = businesses.find(b => b.id === businessId) ?? null
  // Import dialog writes through the same cache, so do not insert a second local copy.
  const handleImported = (_imp: SalesImport) => setRefreshKey(k => k + 1)

  // Current scope is reactive. Only main may additionally aggregate the user's
  // own businesses; never reuse an old list after the scope changes.
  const ownScopeIds = useMemo(() => businessId === "main" ? ownBusinesses(businesses, authUser?.id).map(b => b.id) : [], [businessId, businesses, authUser?.id])
  const [other, setOther] = useState<{key:string; sales:SalesImport[]; recipes:Recipe[]; menus:Menu[]} | null>(null)
  const scopeKey = JSON.stringify(ownScopeIds)
  useEffect(() => {
    let cancelled = false
    const read = async () => {
      await Promise.all(ownScopeIds.flatMap(id => [ensureSalesImportsLoaded(id), ensureSellablesLoaded(id), ensureMenusLoaded(id)]))
      if (!cancelled) setOther({key: scopeKey, sales: ownScopeIds.flatMap(id => getSalesImports(id)), recipes: ownScopeIds.flatMap(id => getSellableRecipes(id)), menus: ownScopeIds.flatMap(id => getMenus(id))})
    }
    void read()
    return () => { cancelled = true }
  }, [scopeKey, refreshKey])
  const acceptedOther = other?.key === scopeKey ? other : null
  const combinedSalesImports = useMemo(() => [...salesImports, ...(acceptedOther?.sales ?? [])], [salesImports, acceptedOther])
  const combinedRecipes = useMemo(() => [...recipes, ...(acceptedOther?.recipes ?? [])], [recipes, acceptedOther])
  const combinedMenus = useMemo(() => [...menus, ...(acceptedOther?.menus ?? [])], [menus, acceptedOther])
  const combinedBusinessCount = 1 + (acceptedOther ? ownScopeIds.length : 0)

  // Borrar una importación quita todas sus ventas: se confirma antes (docs/204; antes era un
  // solo toque en un ícono sin nombre) y, si falla, la fila vuelve y se avisa.
  const [importToDelete, setImportToDelete] = useState<SalesImport | null>(null)
  const [deletingImport, setDeletingImport] = useState(false)
  const confirmDeleteImport = async () => {
    if (!importToDelete) return
    const target = importToDelete
    setDeletingImport(true)
    try {
      await deleteSalesImport(target.id, businessId)
      setRefreshKey(k => k + 1)
      toast({ title: t("finanzas_delete_import_done") })
    } catch (error) {
      console.error("[finanzas] No se pudo eliminar la importación:", error)
      toast({ title: t("finanzas_delete_import_error"), variant: "destructive" })
    } finally {
      setDeletingImport(false)
      setImportToDelete(null)
    }
  }

  // Periodo cubierto: la union de todas las importaciones cargadas (mas simple y
  // predecible que un selector de fechas para una primera version de este panel).
  const period = useMemo(() => {
    const starts = salesImports.map((i) => i.periodStart).filter(Boolean) as string[]
    const ends = salesImports.map((i) => i.periodEnd).filter(Boolean) as string[]
    return {
      start: starts.length > 0 ? new Date(Math.min(...starts.map((d) => new Date(d).getTime()))).toISOString() : null,
      end: ends.length > 0 ? new Date(Math.max(...ends.map((d) => new Date(d).getTime()))).toISOString() : null,
    }
  }, [salesImports])

  const dishPerformance = useMemo(
    () => aggregateSalesByDish(salesImports, recipes, menus),
    [salesImports, recipes, menus],
  )
  // Cocina vs. barra (docs/136): el Menu Engineering se clasifica dentro de cada área —
  // comparar la popularidad de un shot con la de un plato fuerte no dice nada.
  const areaSplit = useMemo(() => splitSalesByArea(dishPerformance, recipes), [dishPerformance, recipes])
  const hasBarSales = areaSplit.bar.dishCount > 0
  // Pour cost por tipo de bebida (docs/272).
  const barKinds = useMemo(() => splitBarByKind(dishPerformance, recipes), [dishPerformance, recipes])
  const [menuEngineeringArea, setMenuEngineeringArea] = useState<SalesArea | "all">("all")
  const menuEngineeringDishes = useMemo(
    // Sin los platos sin vincular (docs/305): con costo desconocido saldrían con margen del 100 %.
    () => filterDishesByArea(dishPerformance.filter((d) => d.linked), recipes, hasBarSales ? menuEngineeringArea : "all"),
    [dishPerformance, recipes, menuEngineeringArea, hasBarSales],
  )
  const menuEngineering = useMemo(() => classifyMenuEngineering(menuEngineeringDishes), [menuEngineeringDishes])
  // Los mismos umbrales que usa la clasificación, sobre la misma lista (docs/187).
  const { popularityThreshold: avgPopularity, averageUnitMargin: avgMargin } = menuEngineeringThresholds(menuEngineeringDishes)

  const totalRevenue = useMemo(() => dishPerformance.reduce((sum, d) => sum + d.revenue, 0), [dishPerformance])
  const totalTheoreticalCost = useMemo(
    () => dishPerformance.reduce((sum, d) => sum + d.theoreticalCost, 0),
    [dishPerformance],
  )
  // Venta neta sin el ISV incluido en los precios (docs/187), misma base que la Ficha
  // Técnica: el % de costo, el Prime Cost y el P&L se miden sobre lo que es del negocio.
  const totalTax = useMemo(() => dishPerformance.reduce((sum, d) => sum + (d.tax || 0), 0), [dishPerformance])
  const netRevenue = totalRevenue - totalTax
  // Impuesto por tasa, de lo que cada venta guardó (docs/435).
  const taxRates = useMemo(() => taxBreakdown(salesImports.flatMap((i) => i.lines.map((l) => l.tax))), [salesImports])
  // Food cost teórico y margen: solo con los platos que tienen receta (docs/305). La venta sin
  // vincular no tiene costo conocido; antes entraba con costo 0 y mejoraba los dos números.
  const linked = useMemo(() => linkedContribution(dishPerformance), [dishPerformance])
  const coverage = useMemo(() => salesCoverage(dishPerformance), [dishPerformance])
  const theoreticalCostPercent = linked.netRevenue > 0 ? (totalTheoreticalCost / linked.netRevenue) * 100 : 0
  const totalContributionMargin = linked.contributionMargin

  useEffect(()=>{
    const refresh=()=>setRefreshKey(k=>k+1)
    window.addEventListener("purchaseReceiptsUpdated",refresh)
    window.addEventListener("currencyChanged",refresh)
    return()=>{window.removeEventListener("purchaseReceiptsUpdated",refresh);window.removeEventListener("currencyChanged",refresh)}
  },[])
  const currency=getCurrentCurrencyCode()
  const receiptLedger=useConfirmedReceiptsForFinance(businessId,authUser?.id,period.start,period.end,refreshKey)

  const cogsResult = useMemo(
    () =>
      computeCOGS({
        snapshots: inventoryHistory,
        purchaseOrders,
        periodStart: period.start,
        periodEnd: period.end,
        currentInventoryValue,
        confirmedReceipts:receiptLedger.rows,
        confirmedReceiptReturns:receiptLedger.returns,
        currency,
        valuationMethod,
      }),
    [inventoryHistory, purchaseOrders, period, currentInventoryValue, valuationMethod,receiptLedger.rows,receiptLedger.returns,currency],
  )

  const areaCogs = useMemo(
    () =>
      computeCOGSByArea({
        snapshots: inventoryHistory,
        purchaseOrders,
        periodStart: period.start,
        periodEnd: period.end,
        ingredients,
        confirmedReceipts:receiptLedger.rows,
        confirmedReceiptReturns:receiptLedger.returns,
        currency,
        valuationMethod,
      }),
    [inventoryHistory, purchaseOrders, period, ingredients, valuationMethod,receiptLedger.rows,receiptLedger.returns,currency],
  )

  const realCostPercent = netRevenue > 0 ? (cogsResult.cogs / netRevenue) * 100 : 0
  const variance = computeVariance(realCostPercent, theoreticalCostPercent)

  // docs/322: con turnos anotados en el período, el personal sale de los turnos.
  const laborFinance = laborCostForFinance(staffSchedule.shifts, period.start, period.end, prorateMonthlyExpense(business?.expenses?.laborCosts || 0, period.start, period.end))
  const laborCostForPeriod = laborFinance.cost
  // Turnos anotados solo en parte del período (auditoría, docs/380): el personal queda corto.
  const laborCoverage =
    laborFinance.fromShifts && period.start && period.end
      ? laborShiftCoverage(staffSchedule.shifts, period.start, period.end, toIsoDate(new Date()))
      : null
  const primeCostResult = computePrimeCost(cogsResult.cogs, laborCostForPeriod, netRevenue)

  const inventoryTurnover = computeInventoryTurnover(
    cogsResult.cogs,
    cogsResult.initialInventoryValue,
    cogsResult.finalInventoryValue,
  )

  const pnl = useMemo(
    () =>
      buildSimplifiedPnL({
        revenue: netRevenue,
        cogs: cogsResult.cogs,
        expenses: business?.expenses,
        periodStart: period.start,
        periodEnd: period.end,
        ...(laborFinance.fromShifts ? { laborCostOverride: laborFinance.cost } : {}),
        // La comisión es un gasto de la venta (docs/386): antes la utilidad salía de más.
        commission: linked.commission,
      }),
    [netRevenue, cogsResult.cogs, business, period, laborFinance.fromShifts, laborFinance.cost, linked.commission],
  )

  const supplierVariance = useMemo(() => computeSupplierPriceVariance(ingredients), [ingredients])

  // Punto de equilibrio del período (docs/314): costos fijos = gastos del negocio prorrateados
  // (los del P&L, sin el costo de ventas); margen y venta neta solo de los platos con receta.
  const breakEvenResult = useMemo(() => {
    // Sin la comisión: es variable (ya está restada en el margen de cada plato).
    const fixedCosts = pnl.totalExpenses - cogsResult.cogs - pnl.commission
    const linkedDishes = dishPerformance.filter((d) => d.linked)
    const dishesSold = linkedDishes.reduce((sum, d) => sum + d.quantitySold, 0)
    const range = { from: period.start ?? undefined, to: period.end ?? undefined }
    const guests = summarizeTickets(salesImports, range).guests
    return {
      fixedCosts,
      result: breakEvenFromPeriod({ fixedCosts, linkedNetRevenue: linked.netRevenue, linkedContribution: linked.contributionMargin, dishesSold, guests, guestTicketDishes: guestTicketDishes(salesImports, range) }),
    }
  }, [pnl.totalExpenses, pnl.commission, cogsResult.cogs, dishPerformance, salesImports, period, linked])

  // Solo platos con receta (docs/386): sin receta el costo no se conoce y su «margen» era el 100 %.
  const linkedDishes = dishPerformance.filter((d) => d.linked)
  const topMargin = [...linkedDishes].sort((a, b) => b.contributionMargin - a.contributionMargin).slice(0, 8)
  const bottomMargin = [...linkedDishes].sort((a, b) => a.contributionMargin - b.contributionMargin).slice(0, 8)

  // Sin conteo inicial y final del período el COGS no es real (docs/218): antes se mostraba
  // «Food cost real 0 %», «Varianza −28 % · Problema serio» y «Utilidad 100 %».
  const realReady = cogsResult.hasFullData
  const receiptValuation=cogsResult.purchaseValuation
  const incompleteReceipt=receiptValuation&&!receiptValuation.complete
  const realMissingReason=receiptLedger.loading?t("common_loading"):incompleteReceipt?t("receipt_finance_incomplete"):t("finanzas_needs_counts")
  const NOT_READY = "—"
  const varianceLabel =
    !realReady
      ? realMissingReason
      : Math.abs(variance) < 3
      ? t("finanzas_variance_excellent")
      : Math.abs(variance) < 5
        ? t("finanzas_variance_acceptable")
        : t("finanzas_variance_serious")
  const varianceColor = !realReady
    ? "text-muted-foreground"
    : Math.abs(variance) < 3
      ? "text-chart-2"
      : Math.abs(variance) < 5
        ? "text-chart-4"
        : "text-destructive"

  if (financialDataLoading) return financeTimedOut ? (
    <Card className="border-border bg-card"><CardContent className="flex flex-col items-center py-12 gap-3" role="alert">
      <h3 className="font-bold">{t("estadisticas_toast_load_error_title")}</h3>
      <p className="text-muted-foreground">{t("estadisticas_toast_load_error_desc")}</p>
      <Button variant="outline" onClick={retryFinance}>{t("admin_ui_retry")}</Button>
    </CardContent></Card>
  ) : <div className="flex justify-center py-12" role="status"><div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary" /></div>

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold">{t("finanzas_title")}</h2>
            <InfoHint about={t("finanzas_title")}>{t("finanzas_subtitle")}</InfoHint>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {salesImports.length > 0 && (
            <Button variant="outline" onClick={() => setIsCalcInfoOpen(true)} className="gap-2">
              <Calculator className="h-4 w-4" />
              {t("finanzas_calc_info_button")}
            </Button>
          )}
          <Button data-tour="finanzas-import-pos" onClick={() => setIsImportOpen(true)} className="gap-2">
            <UploadCloud className="h-4 w-4" />
            {t("finanzas_import_button")}
          </Button>
        </div>
      </div>

      {/* Historial de ventas por día — pedido explícito del dueño del proyecto: "esos
      datos el usuario lo debería poder ver en reportes y demás". A diferencia del
      resto de este panel (que sigue escopeado a un solo negocio, como siempre),
      este bloque en particular SÍ se combina entre "main" + todos los negocios
      reales cuando se ve a nivel Dashboard (businessId === "main") — ver el efecto
      de combinedSalesImports/combinedRecipes/combinedMenus más abajo. Al entrar
      desde un negocio específico (/business/[id] → Reportes) sigue mostrando solo
      los datos de ESE negocio, igual que el resto del panel. Fuera del bloque
      "salesImports.length === 0" de abajo a propósito: el negocio "main" puede no
      tener ventas propias y aun así tener datos combinados que mostrar. */}
      {/* «Tus negocios» (docs/428): solo en el Dashboard personal, con los negocios de esta cuenta. */}
      {businessId === "main" && <YourBusinessesReport refreshKey={refreshKey} />}

      <SalesHistoryBreakdown
        salesImports={combinedSalesImports}
        recipes={combinedRecipes}
        menus={combinedMenus}
        combinedBusinessCount={combinedBusinessCount}
      />

      {/* Mesas, meseros, pago, hora, propinas, extras y cocina del registro por cuentas y del POS (docs/268) */}
      <TableSalesInsights imports={combinedSalesImports} />

      {/* Cuadre de caja (docs/217) también en Reportes (docs/270): abre el día en Ventas. */}
      {canCashUp === true && (
        <CashUpSummaryCard
          imports={salesImports}
          onOpenDay={() => router.push(businessId === "main" ? "/ventas" : `/ventas?business=${businessId}`)}
        />
      )}

      {salesImports.length === 0 ? (
        <Card className="border-2 border-dashed border-border bg-card">
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <GastrometricsLogo className="h-24 w-24 opacity-[0.08] mb-4" />
            <h3 className="text-lg font-bold mb-2">{t("finanzas_empty_title")}</h3>
            <p className="text-muted-foreground text-sm max-w-md mb-4">{t("finanzas_empty_desc")}</p>
            <Button onClick={() => setIsImportOpen(true)} className="gap-2">
              <UploadCloud className="h-4 w-4" />
              {t("finanzas_import_button")}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Tarjetas principales */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" data-tour="finanzas-key-cards">
            <Card className="border-border bg-card">
              <CardContent className="p-4">
                <p className="text-xs font-semibold text-muted-foreground">
                  {t("finanzas_card_total_sales")}
                </p>
                {/* Ventas netas, la misma base de los porcentajes (docs/387). */}
                <p className="text-2xl font-bold tabular-nums">{formatCurrency(netRevenue)}</p>
                {totalTax > 0.005 && (
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {t("finanzas_card_total_sales_net").replace("{amount}", formatCurrency(totalRevenue))}
                  </p>
                )}
                {taxRates.length > 0 && (
                  <div className="mt-2 space-y-0.5 border-t border-hairline pt-2 text-xs text-muted-foreground" data-tax-by-rate>
                    <p className="flex items-center gap-1 font-medium">
                      {t("tax_by_rate_title")}
                      <CalcHelp
                        title={t("tax_by_rate_title")}
                        steps={taxRates.map((r) => ({ label: `${r.name || t("tax_label")} ${r.percent} %`, formula: `${formatCurrency(r.net)} × ${r.percent} % = ${formatCurrency(r.amount)}` }))}
                        footer={t("tax_by_rate_note")}
                      />
                    </p>
                    {taxRates.map((r) => (
                      <p key={`${r.id}-${r.name}-${r.percent}`} className="flex justify-between gap-2">
                        <span>
                          {r.name || t("tax_label")} {r.percent} %
                        </span>
                        <span className="tabular-nums">{formatCurrency(r.amount)}</span>
                      </p>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
            <Card className="border-border bg-card">
              <CardContent className="p-4">
                <p className="text-xs font-semibold text-muted-foreground">
                  {t("finanzas_card_real_food_cost")}
                </p>
                <p className="text-2xl font-bold tabular-nums">{realReady ? `${realCostPercent.toFixed(1)}%` : NOT_READY}</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {realReady ? `${formatCurrency(cogsResult.cogs)} ${t("finanzas_card_cogs_suffix")}` : realMissingReason}
                </p>
              </CardContent>
            </Card>
            <Card className="border-border bg-card">
              <CardContent className="p-4">
                <p className="text-xs font-semibold text-muted-foreground">
                  {t("finanzas_card_theoretical_food_cost")}
                </p>
                <p className="text-2xl font-bold tabular-nums">{theoreticalCostPercent.toFixed(1)}%</p>
                <p className="text-xs text-muted-foreground mt-0.5">{t("finanzas_card_theoretical_sub")}</p>
              </CardContent>
            </Card>
            <Card className="border-border bg-card">
              <CardContent className="p-4">
                <p className="text-xs font-semibold text-muted-foreground">
                  {t("finanzas_card_variance")}
                </p>
                <p className={`text-2xl font-bold tabular-nums ${varianceColor}`}>
                  {realReady ? `${variance >= 0 ? "+" : ""}${variance.toFixed(1)}%` : NOT_READY}
                </p>
                <p className={`text-xs mt-0.5 ${varianceColor}`}>{varianceLabel}</p>
              </CardContent>
            </Card>
            <Card className="border-border bg-card">
              <CardContent className="p-4">
                <p className="text-xs font-semibold text-muted-foreground">
                  {t("finanzas_card_prime_cost")}
                </p>
                <p className="text-2xl font-bold tabular-nums">{realReady ? `${primeCostResult.primeCostPercent.toFixed(1)}%` : NOT_READY}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{realReady ? t("finanzas_prime_cost_sub") : realMissingReason}</p>
              </CardContent>
            </Card>
            <Card className="border-border bg-card">
              <CardContent className="p-4">
                <p className="text-xs font-semibold text-muted-foreground">
                  {t("finanzas_card_contribution_margin")}
                </p>
                <p className="text-2xl font-bold tabular-nums">{formatCurrency(totalContributionMargin)}</p>
              </CardContent>
            </Card>
            <Card className="border-border bg-card">
              <CardContent className="p-4">
                <p className="text-xs font-semibold text-muted-foreground">
                  {t("finanzas_card_inventory_turnover")}
                </p>
                <p className="text-2xl font-bold tabular-nums">{realReady ? `${inventoryTurnover.toFixed(2)}x` : NOT_READY}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{realReady ? t("finanzas_turnover_sub") : realMissingReason}</p>
              </CardContent>
            </Card>
            <Card className="border-border bg-card">
              <CardContent className="p-4">
                <p className="text-xs font-semibold text-muted-foreground">
                  {t("finanzas_card_net_profit")}
                </p>
                <p className={`text-2xl font-bold tabular-nums ${!realReady || pnl.netProfit >= 0 ? "" : "text-destructive"}`}>
                  {realReady ? formatCurrency(pnl.netProfit) : NOT_READY}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {realReady ? `${pnl.netProfitPercent.toFixed(1)}% ${t("finanzas_net_profit_percent_suffix")}` : realMissingReason}
                </p>
              </CardContent>
            </Card>
          </div>

          <Card className="border-border bg-card" data-testid="finanzas-break-even">
            <CardContent className="p-4 space-y-2">
              <div className="flex items-center gap-1.5"><p className="text-xs font-semibold text-muted-foreground">{t("finanzas_break_even_title")}</p><InfoHint about={t("finanzas_break_even_title")}>{t("finanzas_break_even_hint")}</InfoHint></div>
              {breakEvenResult.result && breakEvenResult.fixedCosts > 0 ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <p className="text-2xl font-bold tabular-nums">{formatCurrency(breakEvenResult.result.netRevenue)}</p>
                    <p className="text-xs text-muted-foreground">{t("finanzas_break_even_revenue")}</p>
                  </div>
                  <div>
                    <p className="text-2xl font-bold tabular-nums">{Math.ceil(breakEvenResult.result.units)}</p>
                    <p className="text-xs text-muted-foreground">{t("finanzas_break_even_dishes")}</p>
                  </div>
                  <div>
                    <p className="text-2xl font-bold tabular-nums">{breakEvenResult.result.covers !== null ? Math.ceil(breakEvenResult.result.covers) : "—"}</p>
                    <p className="text-xs text-muted-foreground">{breakEvenResult.result.covers !== null ? t("finanzas_break_even_covers") : t("finanzas_break_even_no_covers")}</p>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">{breakEvenResult.fixedCosts > 0 ? t("finanzas_break_even_no_margin") : t("finanzas_break_even_no_expenses")}</p>
              )}
            </CardContent>
          </Card>

          {coverage.unlinkedCount > 0 && (
            <div className="flex items-start gap-2 text-sm bg-warning-soft text-warning border border-warning/40 rounded-lg px-4 py-3" data-testid="finanzas-unlinked-warning">
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
              <p>
                {t("finanzas_unlinked_coverage")
                  .replace("{percent}", coverage.unlinkedPercent.toFixed(1))
                  .replace("{amount}", formatCurrency(coverage.unlinkedNetRevenue))
                  .replace("{count}", String(coverage.unlinkedCount))}
              </p>
            </div>
          )}

          {laborCoverage?.partial && laborCoverage.firstDay && laborCoverage.lastDay && (
            <div className="flex items-start gap-2 text-sm bg-warning-soft text-warning border border-warning/40 rounded-lg px-4 py-3" data-testid="finanzas-labor-partial">
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
              <p>
                {t("finanzas_labor_partial")
                  .replace("{from}", formatDate(laborCoverage.firstDay))
                  .replace("{to}", formatDate(laborCoverage.lastDay))
                  .replace("{amount}", formatCurrency(laborCostForPeriod))}
              </p>
            </div>
          )}

          {receiptValuation && (receiptValuation.standaloneCount>0||receiptValuation.returns>0||incompleteReceipt) && (
            <Card className="border-border bg-card" data-testid="finance-receipt-valuation">
              <CardHeader><CardTitle className="text-base">{t("receipt_finance_title")}</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-sm">
                {receiptLedger.loading ? <p>{t("common_loading")}</p> : <>
                  <p>{t("receipt_finance_known_receipts").replace("{amount}",receiptValuation.complete||receiptValuation.hasKnownGross?formatCurrency(receiptValuation.gross):"—")}</p>
                  <p>{t("receipt_finance_standalone").replace("{amount}",receiptValuation.complete||receiptValuation.standaloneLines.length?formatCurrency(receiptValuation.standaloneGross):"—")}</p>
                  {receiptValuation.returns>0&&<p>{t("receipt_finance_returns").replace("{amount}",formatCurrency(receiptValuation.returns))}</p>}
                  {incompleteReceipt&&<p className="text-warning" role="status">{t("receipt_finance_incomplete")}</p>}
                  {receiptValuation.unknownLines>0&&<p>{t("receipt_finance_unknown").replace("{count}",String(receiptValuation.unknownLines))}</p>}
                  {receiptValuation.currencyMismatches>0&&<p>{t("receipt_finance_currency").replace("{count}",String(receiptValuation.currencyMismatches))}</p>}
                  {receiptValuation.missingAttached>0&&<p>{t("receipt_finance_missing_order").replace("{count}",String(receiptValuation.missingAttached))}</p>}
                  {receiptValuation.ledgerUnavailable&&<div className="flex flex-wrap gap-2 items-center"><span>{t("receipt_finance_unavailable")}</span><Button variant="outline" size="sm" onClick={receiptLedger.retry}>{t("admin_ui_retry")}</Button></div>}
                </>}
              </CardContent>
            </Card>
          )}
          {!cogsResult.hasFullData && !incompleteReceipt && (
            <div className="flex items-start gap-2 text-sm bg-warning-soft text-warning border border-warning/40 rounded-lg px-4 py-3">
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
              <p>
                {t("finanzas_no_full_data_before")}{" "}
                <span className="font-medium">{t("nav_inventario")}</span> {t("finanzas_no_full_data_after")}
              </p>
            </div>
          )}


          {hasBarSales && (
            <Card className="border-border bg-card">
              <CardHeader>
                <CardTitle className="text-base">{t("finanzas_area_title")} {" "}<InfoHint about={t("finanzas_area_title")}>{t("finanzas_area_desc")}</InfoHint></CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-px rounded-lg overflow-hidden bg-border">
                  {(["kitchen", "bar"] as const).map((area) => {
                    const totals = areaSplit[area]
                    const realCost = areaCogs.hasFullData ? areaCogs[area] : null
                    // Sobre la venta sin ISV, igual que el food cost real de arriba (docs/386).
                    const realPercent = realCost !== null && totals.netRevenue > 0 ? (realCost / totals.netRevenue) * 100 : null
                    return (
                      <div key={area} className="bg-card p-4 space-y-3">
                        <div className="flex items-baseline justify-between">
                          <span className="text-sm font-semibold">
                            {area === "kitchen" ? t("finanzas_area_kitchen") : t("finanzas_area_bar")}
                          </span>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {t("finanzas_area_mix").replace("{percent}", totals.mixPercent.toFixed(1))}
                          </span>
                        </div>
                        <p className="text-2xl font-semibold tabular-nums">{formatCurrency(totals.revenue)}</p>
                        <div className="grid grid-cols-2 gap-3 text-sm">
                          <div>
                            <p className="text-xs text-muted-foreground">{t("finanzas_area_theoretical")}</p>
                            <p className="font-medium tabular-nums">{totals.costPercent.toFixed(1)}%</p>
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground">{t("finanzas_area_real")}</p>
                            <p className="font-medium tabular-nums">{realPercent !== null ? `${realPercent.toFixed(1)}%` : "—"}</p>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
                <p className="text-xs text-muted-foreground mt-3">
                  {areaCogs.hasFullData ? t("finanzas_area_bar_hint") : t("finanzas_area_real_missing")}
                </p>

                {barKinds.length > 0 && (
                  <div className="mt-5 space-y-2" data-tour="finanzas-bar-kinds">
                    <div className="flex items-center gap-1.5"><p className="text-sm font-semibold">{t("bar_kind_report_title")}</p><InfoHint about={t("bar_kind_report_title")}>{t("bar_kind_report_desc")}</InfoHint></div>
                    <div className="overflow-x-auto rounded-lg border border-border">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>{t("bar_kind_col_type")}</TableHead>
                            <TableHead className="text-right">{t("bar_kind_col_sales")}</TableHead>
                            <TableHead className="hidden text-right sm:table-cell">{t("bar_kind_col_cost")}</TableHead>
                            <TableHead className="text-right">{t("bar_kind_col_pour")}</TableHead>
                            <TableHead className="text-right">{t("bar_kind_col_target")}</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {barKinds.map((row) => {
                            const over = row.target !== null && row.pourCost > row.target + 0.05
                            return (
                              <TableRow key={row.kind}>
                                <TableCell className="font-medium">{getClassificationLabel(BAR_CLASSIFICATIONS[row.kind], language)}</TableCell>
                                <TableCell className="text-right tabular-nums">{formatCurrency(row.revenue)}</TableCell>
                                <TableCell className="hidden text-right tabular-nums sm:table-cell">{formatCurrency(row.theoreticalCost)}</TableCell>
                                <TableCell className={`text-right tabular-nums font-medium ${over ? "text-warning" : ""}`} title={over ? t("bar_kind_over_target") : undefined}>
                                  {row.pourCost.toFixed(1)}%
                                </TableCell>
                                <TableCell className="text-right tabular-nums text-muted-foreground">{row.target !== null ? `${row.target.toFixed(1)}%` : "—"}</TableCell>
                              </TableRow>
                            )
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Margen de contribución por plato */}
            <Card className="border-border bg-card">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  {t("finanzas_best_contribution_margin_title")}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={Math.max(160, topMargin.length * 26)}>
                  <BarChart
                    data={topMargin.map((d) => ({ name: d.name, margin: d.contributionMargin }))}
                    layout="vertical"
                    margin={{ left: 8, right: 16 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="hsl(var(--border))" />
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={128}
                      tick={{ fontSize: 11 }}
                      tickFormatter={(name: string) => (name.length > 18 ? `${name.slice(0, 17)}…` : name)}
                    />
                    <Tooltip
                      formatter={(v: any) => formatCurrency(Number(v))}
                      contentStyle={{
                        backgroundColor: "hsl(var(--popover))",
                        borderColor: "hsl(var(--border))",
                        borderRadius: 8,
                      }}
                      labelStyle={{ color: "hsl(var(--popover-foreground))" }}
                      itemStyle={{ color: "hsl(var(--popover-foreground))" }}
                    />
                    <Bar dataKey="margin" fill="hsl(var(--chart-1))" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card className="border-border bg-card">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  {t("finanzas_lowest_contribution_margin_title")}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={Math.max(160, bottomMargin.length * 26)}>
                  <BarChart
                    data={bottomMargin.map((d) => ({ name: d.name, margin: d.contributionMargin }))}
                    layout="vertical"
                    margin={{ left: 8, right: 16 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="hsl(var(--border))" />
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={128}
                      tick={{ fontSize: 11 }}
                      tickFormatter={(name: string) => (name.length > 18 ? `${name.slice(0, 17)}…` : name)}
                    />
                    <Tooltip
                      formatter={(v: any) => formatCurrency(Number(v))}
                      contentStyle={{
                        backgroundColor: "hsl(var(--popover))",
                        borderColor: "hsl(var(--border))",
                        borderRadius: 8,
                      }}
                      labelStyle={{ color: "hsl(var(--popover-foreground))" }}
                      itemStyle={{ color: "hsl(var(--popover-foreground))" }}
                    />
                    <Bar dataKey="margin" fill="hsl(var(--chart-3))" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          {/* Menu Engineering */}
          <Card className="border-border bg-card">
            <CardHeader>
              <CardTitle className="text-base">{t("finanzas_menu_engineering_title")} {" "}<InfoHint about={t("finanzas_menu_engineering_title")}>{t("finanzas_menu_engineering_desc")}</InfoHint></CardTitle>
              {hasBarSales && (
                <div className="flex gap-1 pt-2" role="group" aria-label={t("finanzas_area_title")}>
                  {(["all", "kitchen", "bar"] as const).map((area) => (
                    <Button
                      key={area}
                      type="button"
                      size="sm"
                      variant={menuEngineeringArea === area ? "selected" : "outline"}
                      aria-pressed={menuEngineeringArea === area}
                      onClick={() => setMenuEngineeringArea(area)}
                    >
                      {area === "all"
                        ? t("finanzas_area_all")
                        : area === "kitchen"
                          ? t("finanzas_area_kitchen")
                          : t("finanzas_area_bar")}
                    </Button>
                  ))}
                </div>
              )}
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {(Object.keys(classificationMeta) as MenuEngineeringClass[]).map((cls) => {
                  const meta = classificationMeta[cls]
                  const Icon = meta.icon
                  const items = menuEngineering.filter((d) => d.classification === cls)
                  return (
                    <div key={cls} className="border rounded-lg p-3 space-y-2">
                      <div className="flex items-center gap-2">
                        <Icon className={`h-4 w-4 ${meta.color}`} />
                        <span className="font-semibold text-sm">{meta.label}</span>
                        <Badge variant="outline" className="ml-auto text-xs">
                          {items.length}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">{meta.desc}</p>
                      <div className="space-y-1 max-h-32 overflow-y-auto pr-1">
                        {items.slice(0, 8).map((d) => (
                          <div key={d.recipeId || d.name} className="text-xs truncate" title={d.name}>
                            {d.name}
                          </div>
                        ))}
                        {items.length === 0 && (
                          <p className="text-xs text-muted-foreground italic">{t("finanzas_no_dishes")}</p>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </CardContent>
          </Card>

          {/* Ventas por tipo de plato (docs/325): mismos platos que el Menu Engineering. */}
          <DishTypeSalesCard dishes={dishPerformance} recipes={recipes} ingredients={ingredients} />

          {/* Tabla detallada por plato */}
          <Card className="border-border bg-card">
            <CardHeader>
              <CardTitle className="text-base">{t("finanzas_dish_detail_title")}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="border rounded-md max-h-96 overflow-auto">
                <Table>
                  <TableHeader className="sticky top-0 bg-background">
                    <TableRow>
                      <TableHead className="min-w-[160px]">{t("finanzas_table_dish")}</TableHead>
                      <TableHead className="text-right">{t("finanzas_table_qty")}</TableHead>
                      <TableHead className="text-right">{t("finanzas_table_price")}</TableHead>
                      <TableHead className="text-right">{t("finanzas_table_unit_cost")}</TableHead>
                      <TableHead className="text-right">{t("finanzas_table_total_cost")}</TableHead>
                      <TableHead className="text-right">{t("finanzas_table_margin")}</TableHead>
                      <TableHead className="text-right">{t("finanzas_table_margin_percent")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {dishPerformance.map((d) => (
                      <TableRow key={`${d.recipeId || d.name}${d.noCost ? "-nocost" : ""}`}>
                        <TableCell className="text-sm max-w-[240px]">
                          <span className="truncate block" title={d.name}>
                            {d.name}
                          </span>
                          {!d.linked && (
                            <Badge variant="outline" className="mt-1 text-xs text-warning">
                              {d.noCost ? t("products_no_cost") : t("finanzas_unlinked_badge")}
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right text-sm tabular-nums">{d.quantitySold}</TableCell>
                        <TableCell className="text-right text-sm tabular-nums">{formatCurrency(d.unitPrice)}</TableCell>
                        <TableCell className="text-right text-sm tabular-nums">{d.linked ? formatCurrency(d.unitCost) : "—"}</TableCell>
                        <TableCell className="text-right text-sm tabular-nums">
                          {d.linked ? formatCurrency(d.theoreticalCost) : "—"}
                        </TableCell>
                        <TableCell className="text-right text-sm tabular-nums">
                          {d.linked ? formatCurrency(d.contributionMargin) : "—"}
                        </TableCell>
                        <TableCell className="text-right text-sm tabular-nums">
                          {d.linked ? `${d.contributionMarginPercent.toFixed(1)}%` : "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* P&L simplificado */}
            <Card className="border-border bg-card">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  {t("finanzas_pnl_title")}
                  <InfoHint about={t("finanzas_pnl_title")}>{t("finanzas_pnl_desc")}</InfoHint>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("finanzas_pnl_sales")}</span>
                  <span className="tabular-nums font-medium">{formatCurrency(pnl.revenue)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("finanzas_pnl_cogs")}</span>
                  {/* Sin conteo inicial y final el COGS no se conoce (docs/307): antes salía 0 y la utilidad, 100 %. */}
                  <span className="tabular-nums">{realReady ? `-${formatCurrency(pnl.cogs)}` : NOT_READY}</span>
                </div>
                {pnl.commission > 0.005 && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("finanzas_pnl_commission")}</span>
                    <span className="tabular-nums">-{formatCurrency(pnl.commission)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("finanzas_pnl_labor_cost")}</span>
                  <span className="tabular-nums">-{formatCurrency(pnl.laborCost)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("finanzas_pnl_rent")}</span>
                  <span className="tabular-nums">-{formatCurrency(pnl.rent)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("finanzas_pnl_utilities")}</span>
                  <span className="tabular-nums">-{formatCurrency(pnl.utilities)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("finanzas_pnl_operational_costs")}</span>
                  <span className="tabular-nums">-{formatCurrency(pnl.operationalCosts)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("finanzas_pnl_marketing")}</span>
                  <span className="tabular-nums">-{formatCurrency(pnl.marketing)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">{t("finanzas_pnl_other_expenses")}</span>
                  <span className="tabular-nums">-{formatCurrency(pnl.otherExpenses)}</span>
                </div>
                <div className="h-px bg-border my-2" />
                <div className="flex justify-between font-bold">
                  <span>{t("finanzas_card_net_profit")}</span>
                  <span className={`tabular-nums ${!realReady ? "" : pnl.netProfit >= 0 ? "text-chart-2" : "text-destructive"}`}>
                    {realReady ? `${formatCurrency(pnl.netProfit)} (${pnl.netProfitPercent.toFixed(1)}%)` : NOT_READY}
                  </span>
                </div>
                {!realReady && <p className="text-xs text-muted-foreground mt-1">{realMissingReason}</p>}
              </CardContent>
            </Card>

            {/* Varianza de precios de proveedores */}
            <Card className="border-border bg-card">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  {t("finanzas_supplier_variance_title")}
                  <InfoHint about={t("finanzas_supplier_variance_title")}>{t("finanzas_supplier_variance_desc")}</InfoHint>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 max-h-72 overflow-y-auto">
                {supplierVariance.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("finanzas_no_variance")}</p>
                ) : (
                  supplierVariance.map((v) => (
                    <div
                      key={v.ingredientId}
                      className="flex items-center justify-between text-sm bg-muted/20 rounded-lg px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate">{v.ingredientName}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          {v.supplier || t("finanzas_no_supplier")}
                        </p>
                      </div>
                      <span
                        className={`font-semibold tabular-nums shrink-0 ${v.variancePercent > 0 ? "text-destructive" : "text-chart-2"}`}
                      >
                        {v.variancePercent >= 0 ? "+" : ""}
                        {v.variancePercent.toFixed(1)}%
                      </span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          {/* Historial de importaciones */}
          <Card className="border-border bg-card">
            <CardHeader>
              <CardTitle className="text-base">{t("finanzas_recent_imports_title")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {salesImports.map((imp) => (
                <div
                  key={imp.id}
                  className="flex items-center justify-between text-sm bg-muted/20 rounded-lg px-3 py-2"
                >
                  <div className="min-w-0">
                    {/* BUG CORREGIDO: esto era un <p> envolviendo un <Badge> (que
                    renderiza un <div>) — <div> dentro de <p> es HTML invalido y
                    causaba un error real de hidratacion en consola. Un <div> aqui
                    cumple exactamente el mismo rol visual (flex row), sin la regla
                    de anidado que <p> sí tiene. */}
                    <div className="font-medium truncate flex items-center gap-2">
                      <span className="truncate">{salesImportDisplayName(imp, t, language)}</span>
                      {imp.source === "manual" && (
                        <Badge variant="secondary" className="shrink-0 text-xs">
                          {t("finanzas_manual_entry_badge")}
                        </Badge>
                      )}
                      {imp.source === "invoice" && (
                        <Link href={`/ventas?tab=facturas&business=${businessId}`}>
                          <Badge variant="secondary" className="shrink-0 text-xs hover:bg-primary/10 cursor-pointer">
                            {t("finanzas_invoice_badge")}
                          </Badge>
                        </Link>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {formatDateTime(imp.importedAt)} · {imp.lineCount} {t("finanzas_import_rows_suffix")} ·{" "}
                      {formatCurrency(imp.totalRevenue)}
                      {imp.unmatchedDishNames.length > 0 &&
                        ` · ${imp.unmatchedDishNames.length} ${t("finanzas_unlinked_badge")}`}
                    </p>
                  </div>
                  {/* Una fila que vino de una factura se borra borrando la factura (ver
                      app/facturas/page.tsx), no desde acá — borrarla solo de este
                      lado dejaría la factura viva pero invisible para Finanzas. */}
                  {imp.source !== "invoice" && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setImportToDelete(imp)}
                      className="shrink-0"
                      aria-label={t("finanzas_delete_import_aria")}
                      title={t("finanzas_delete_import_aria")}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        </>
      )}

      <Dialog open={!!importToDelete} onOpenChange={(next) => !next && !deletingImport && setImportToDelete(null)}>
        <DialogContent className="bg-card border-border max-w-md">
          <DialogHeader>
            <DialogTitle className="text-destructive flex items-center gap-2">
              {t("finanzas_delete_import_title")}
            </DialogTitle>
            <DialogDescription>
              <strong>«{importToDelete ? salesImportDisplayName(importToDelete, t, language) : ""}»</strong>{" "}
              {t("finanzas_delete_import_desc").replace("{count}", String(importToDelete?.lineCount ?? 0))}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setImportToDelete(null)} disabled={deletingImport} className="w-full sm:w-auto">
              {t("common_cancel")}
            </Button>
            <Button variant="destructive" onClick={confirmDeleteImport} disabled={deletingImport} className="w-full sm:w-auto">
              <Trash2 className="h-4 w-4 mr-2" />
              {t("common_delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <POSSalesImportDialog
        open={isImportOpen}
        onOpenChange={setIsImportOpen}
        businessId={businessId}
        recipes={recipes}
        onImported={handleImported}
      />

      <FinanzasCalculationDialog
        open={isCalcInfoOpen}
        onOpenChange={setIsCalcInfoOpen}
        totalRevenue={netRevenue}
        linkedRevenue={linked.netRevenue}
        totalTheoreticalCost={totalTheoreticalCost}
        totalCommission={linked.commission}
        theoreticalCostPercent={theoreticalCostPercent}
        cogsResult={cogsResult}
        realCostPercent={realCostPercent}
        variance={variance}
        periodStart={period.start}
        periodEnd={period.end}
        laborCostMonthly={business?.expenses?.laborCosts || 0}
        laborCostForPeriod={laborCostForPeriod}
        laborFromShifts={laborFinance.fromShifts}
        primeCostResult={primeCostResult}
        totalContributionMargin={totalContributionMargin}
        inventoryTurnover={inventoryTurnover}
        pnl={pnl}
        supplierVarianceExample={supplierVariance[0] || null}
        dishCount={menuEngineeringDishes.length}
        avgPopularity={avgPopularity}
        avgMargin={avgMargin}
      />
    </div>
  )
}
