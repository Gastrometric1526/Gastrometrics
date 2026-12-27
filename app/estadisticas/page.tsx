"use client"

import { AdviceSignal,hasGuidanceFact,markGuidanceFact } from "@/lib/contextual-guidance/client"
import { isExampleIngredientName,isExampleRecipeName } from "@/lib/example-seed"

import {isBeverageRecipe} from "@/lib/beverage"
import { recipeServingCost } from "@/lib/menu-cost"
import { Suspense, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { InfoHint } from "@/components/info-hint"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Sidebar } from "@/components/sidebar"
import { GastrometricsLogo } from "@/components/gastrometrics-logo"
import { ServiceTimingReport } from "@/components/service-timing-report"
import { ReportExportDialog } from "@/components/report-export-dialog"
import { useCanSeeCosts } from "@/components/cost-gate"
import { SalesReportsNav } from "@/components/sales-reports-nav"
import { EstadisticasTour } from "@/components/page-tours"
import { AuthGuard } from "@/components/auth-guard"
import { EstadisticasFinanzasTab } from "@/components/estadisticas-finanzas-tab"
import { EstadisticasProveedoresTab } from "@/components/estadisticas-proveedores-tab"
import { EstadisticasMermaTab } from "@/components/estadisticas-merma-tab"
import { Truck, Scale, Clock } from "lucide-react"
import { GmReports, GmPlan, GmShifts } from "@/components/icons/gm-icons" // ícono propio del módulo (docs/307)
import { EstadisticasPlanearTab } from "@/components/estadisticas-planear-tab"
import { EstadisticasPersonalTab } from "@/components/estadisticas-personal-tab"
import { useFeatureAccess, useActiveMembership } from "@/lib/plan-access"
import { FeatureLockedPage, FeatureLockedInline } from "@/components/feature-locked"
import { AdminRestrictedPage, AdminRestrictedInline } from "@/components/admin-restricted"
import { getAccessBlockReason } from "@/lib/plan-access"
import { useLanguage } from "@/contexts/language-context"
import {
  ArrowLeft,
  BarChart3,
  Wallet,
  CircleHelp,
} from "lucide-react"
import { StationsReportCard } from "@/components/stations-report-card"
import { EstadisticasPanoramaInfoDialog } from "@/components/estadisticas-panorama-info-dialog"
import {
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  Legend,
} from "recharts"
import { isSubRecipe, useRecipes, useRecipesLoaded, ensureRecipesLoaded } from "@/lib/storage/recipes"
import { useIngredients, useIngredientsLoaded, ensureIngredientsLoaded } from "@/lib/storage/ingredients"
import { useInventory, useInventoryLoaded, getInventoryStats, ensureInventoryLoaded } from "@/lib/storage/inventory"
import { usePurchaseOrders, usePurchaseOrdersLoaded, ensurePurchaseOrdersLoaded } from "@/lib/storage/purchase-orders"
import { useSalesImports, useSalesImportsLoaded, ensureSalesImportsLoaded } from "@/lib/storage/sales-imports"
import { useMenus, useMenusLoaded, ensureMenusLoaded } from "@/lib/menus"
import { getPriceChangeHistory } from "@/lib/recalculate"
import { formatCurrency } from "@/lib/currency"
import type { Recipe, Classification } from "@/types/recipe"
import { SUBRECIPE_CLASSIFICATION } from "@/types/recipe"
import { unitAbbreviations } from "@/types/ingredient"
import { getClassificationLabel } from "@/lib/classification-labels"
import { getCategoryLabel, getUnitLabel, getUnitLabelFor } from "@/lib/ingredient-labels"
import { buildPackageContentLookup } from "@/lib/inventory-value"
import { valueInventory, valueByCategory } from "@/lib/inventory-valuation"
import { useValuationMethod } from "@/lib/inventory-valuation-setting"
import { toIsoDate } from "@/lib/date-format"
import { forecastSales } from "@/lib/forecast"
import { useAuth } from "@/contexts/auth-context"
import { formatUnitPrice } from "@/lib/currency"
import { formatDate } from "@/lib/date-format"
import { unitCostPercent, unitMarginAmount } from "@/lib/recipe-pricing"

const chartTokens = ["chart-1", "chart-2", "chart-3", "chart-4", "chart-5", "chart-6", "chart-7"] as const

// Tailwind necesita ver cada clase completa como string literal en el código fuente para
// generarla — por eso este mapa existe en vez de armar las clases con template strings.
const chartColorClasses: Record<(typeof chartTokens)[number], { softBg: string; text: string; solidBg: string }> = {
  "chart-1": { softBg: "bg-chart-1/10", text: "text-chart-1", solidBg: "bg-chart-1" },
  "chart-2": { softBg: "bg-chart-2/10", text: "text-chart-2", solidBg: "bg-chart-2" },
  "chart-3": { softBg: "bg-chart-3/10", text: "text-chart-3", solidBg: "bg-chart-3" },
  "chart-4": { softBg: "bg-chart-4/10", text: "text-chart-4", solidBg: "bg-chart-4" },
  "chart-5": { softBg: "bg-chart-5/10", text: "text-chart-5", solidBg: "bg-chart-5" },
  "chart-6": { softBg: "bg-chart-6/10", text: "text-chart-6", solidBg: "bg-chart-6" },
  "chart-7": { softBg: "bg-chart-7/10", text: "text-chart-7", solidBg: "bg-chart-7" },
}

// Mismos tokens de color que chartColorClasses, pero como valores hsl() usables
// directamente en el fill de recharts (que no puede leer clases de Tailwind).
const chartHslColors = chartTokens.map((t) => `hsl(var(--${t}))`)

function CategoryPieChart({
  data,
  valueFormatter,
}: {
  data: [string, number][]
  valueFormatter?: (value: number) => string
}) {
  const chartData = data.map(([name, value]) => ({ name, value }))
  return (
    <ResponsiveContainer width="100%" height={220}>
      <PieChart>
        <Pie
          data={chartData}
          dataKey="value"
          nameKey="name"
          cx="50%"
          cy="50%"
          outerRadius={85}
          paddingAngle={chartData.length > 1 ? 1 : 0}
          stroke="hsl(var(--card))"
          strokeWidth={2}
        >
          {chartData.map((_, i) => (
            <Cell key={i} fill={chartHslColors[i % chartHslColors.length]} />
          ))}
        </Pie>
        <Tooltip
          formatter={valueFormatter ? (value) => valueFormatter(typeof value === "number" ? value : Number(value)) : undefined}
          contentStyle={{
            backgroundColor: "hsl(var(--popover))",
            borderColor: "hsl(var(--border))",
            borderRadius: 8,
          }}
          labelStyle={{ color: "hsl(var(--popover-foreground))" }}
          itemStyle={{ color: "hsl(var(--popover-foreground))" }}
        />
        <Legend wrapperStyle={{ fontSize: 12 }} />
      </PieChart>
    </ResponsiveContainer>
  )
}

function StatCard({
  label,
  value,
  sub,
  token,
}: {
  label: string
  value: string
  sub?: string
  token: (typeof chartTokens)[number]
}) {
  // Celda de la franja de cifras (identidad «Oficio de cocina», docs/371): sin tarjeta ni burbuja
  // de color; sin ícono junto a la etiqueta (ya dice qué es). `token` ya no pinta la cifra.
  void token
  void chartColorClasses
  return (
    <div className="min-w-0 border-b border-border py-3 pr-4 [container-type:inline-size]">
      <p className="text-xs font-semibold text-muted-foreground">
        <span className="[overflow-wrap:anywhere]">{label}</span>
      </p>
      <p className="mt-0.5 truncate text-2xl font-bold tracking-tight text-foreground">{value || "—"}</p>
      {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
    </div>
  )
}

function BreakdownBar({
  label,
  count,
  total,
  token,
}: {
  label: string
  count: number
  total: number
  token: (typeof chartTokens)[number]
}) {
  const pct = total > 0 ? Math.round((count / total) * 100) : 0
  const colors = chartColorClasses[token]
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-sm">
        <span className="text-foreground truncate pr-2">{label}</span>
        <span className="text-muted-foreground tabular-nums shrink-0">
          {count} · {pct}%
        </span>
      </div>
      <div className="h-2 rounded-full bg-muted overflow-hidden">
        <div className={`h-full rounded-full ${colors.solidBg}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

function EstadisticasContent() {
  const searchParams = useSearchParams()
  const businessId = searchParams.get("business") || "main"
  const { authChecked, isLoggedIn, user } = useAuth()
  const canAccessPanorama = useFeatureAccess("stats_panorama")
  const { t } = useLanguage()
  if (!authChecked || !isLoggedIn || !user) return <AuthGuard>{null}</AuthGuard>
  if (canAccessPanorama === null) return null
  if (!canAccessPanorama) return getAccessBlockReason("stats_panorama") === "admin" ? (
    <AdminRestrictedPage sectionName={t("estadisticas_title")} />
  ) : (
    <FeatureLockedPage feature="stats_panorama" title={t("estadisticas_locked_title")} description={t("estadisticas_locked_desc")} />
  )
  return <ScopedEstadisticas key={JSON.stringify([user.id, businessId])} businessId={businessId} />
}

function ScopedEstadisticas({ businessId }: { businessId: string }) {
  const searchParams = useSearchParams()
  const canAccessPanorama = useFeatureAccess("stats_panorama")
  const canAccessFinance = useFeatureAccess("stats_finance")
  const serviceAccess=useFeatureAccess("pos_pro")
  const membership=useActiveMembership()
  const canServiceTiming=serviceAccess===true&&!membership.active
  const seeCosts = useCanSeeCosts()
  const { t, language } = useLanguage()
  // Subscribe to accepted cache snapshots. An early read can be superseded by
  // auth reset or retry, so its completion alone is not evidence of loaded data.
  const recipes = useRecipes(businessId)
  const ingredients = useIngredients(businessId)
  const menus = useMenus(businessId)
  const inventoryItems = useInventory(businessId)
  const purchaseOrders = usePurchaseOrders(businessId)
  const salesImports = useSalesImports(businessId)
  const recipesReady = useRecipesLoaded(businessId)
  const ingredientsReady = useIngredientsLoaded(businessId)
  const menusReady = useMenusLoaded(businessId)
  const inventoryReady = useInventoryLoaded(businessId)
  const ordersReady = usePurchaseOrdersLoaded(businessId)
  const salesReady = useSalesImportsLoaded(businessId)
  const isLoading = !(recipesReady && ingredientsReady && menusReady && inventoryReady && ordersReady && salesReady)
  const [loadTimedOut, setLoadTimedOut] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  useEffect(() => {
    setLoadTimedOut(false)
    if (!isLoading) return
    const timer = setTimeout(() => setLoadTimedOut(true), 15_000)
    return () => clearTimeout(timer)
  }, [isLoading, loadAttempt])
  const retryLoad = () => {
    setLoadAttempt(n => n + 1)
    void Promise.all([ensureRecipesLoaded(businessId), ensureIngredientsLoaded(businessId), ensureMenusLoaded(businessId), ensureInventoryLoaded(businessId), ensurePurchaseOrdersLoaded(businessId), ensureSalesImportsLoaded(businessId)])
  }
  const menuCount = menus.length
  const salesImportsCount = salesImports.length
  const purchaseOrdersCount = purchaseOrders.length
  const purchaseOrdersTotal = purchaseOrders.reduce((sum, order) => sum + (order.total || 0), 0)
  const inventoryStats = useMemo(() => getInventoryStats(businessId), [businessId, inventoryItems, ingredients])
  const priceHistory = useMemo(() => getPriceChangeHistory(businessId), [businessId, ingredients])
  const [isPanoramaInfoOpen, setIsPanoramaInfoOpen] = useState(false)

  // Solo platos que se venden: una subreceta (la salsa) tiene precio sugerido pero no se
  // vende sola; contarla subía el costo % promedio y movía «Mejor/peor margen» (docs/218).
  // Igual que el margen promedio del Dashboard.
  const recipesWithPricing = useMemo(
    () => seeCosts ? recipes.filter((r) => !isSubRecipe(r) && (r.unitPrice || 0) > 0 && (r.costPerServing || 0) >= 0) : [],
    [recipes, seeCosts],
  )

  // Pedido explícito del dueño del proyecto: una subreceta (SUBRECIPE_CLASSIFICATION,
  // ver lib/subrecipe/core.ts) crea/actualiza automáticamente un ingrediente vinculado
  // en la base de datos (categoría "Sub Receta / produccion (Mise en place)") para que
  // otras recetas puedan usarla como si fuera un ingrediente más — pero esa fila NO es
  // un ingrediente real que se compra, es la misma receta ya contada en "RECETAS".
  // Sin este filtro, el catálogo de ingredientes de Estadísticas (total, desglose por
  // categoría, más caros) contaba/mezclaba dos veces lo mismo. `realIngredients` es lo
  // que de verdad se compra; `subRecipeIngredientsCount` se muestra aparte, no se oculta.
  const realIngredients = useMemo(
    () => ingredients.filter((ing) => ing.category !== SUBRECIPE_CLASSIFICATION),
    [ingredients],
  )
  const subRecipeIngredientsCount = ingredients.length - realIngredients.length

  // Costo % y margen por plato medidos como en la Ficha Técnica: sobre la venta sin el
  // ISV incluido en precios Food Cost % y menos la comisión (docs/188). Antes el ISV
  // contaba como venta: el costo % salía más bajo y el margen más alto que en la Ficha.
  const avgCostPercent = useMemo(() => {
    if (recipesWithPricing.length === 0) return 0
    const total = recipesWithPricing.reduce((sum, r) => sum + unitCostPercent(r, r.unitPrice || 0, recipeServingCost(r)), 0)
    return total / recipesWithPricing.length
  }, [recipesWithPricing])

  const avgMargin = useMemo(() => {
    if (recipesWithPricing.length === 0) return 0
    const total = recipesWithPricing.reduce((sum, r) => sum + marginOf(r), 0)
    return total / recipesWithPricing.length
  }, [recipesWithPricing])

  const recipesByClassification = useMemo(() => {
    const map = new Map<string, number>()
    recipes.forEach((r) => {
      const key = r.classification || "Sin clasificar"
      map.set(key, (map.get(key) || 0) + 1)
    })
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
  }, [recipes])

  const ingredientsByCategory = useMemo(() => {
    const map = new Map<string, number>()
    realIngredients.forEach((i) => {
      const key = i.category || "Sin categoría"
      map.set(key, (map.get(key) || 0) + 1)
    })
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
  }, [realIngredients])

  // Pedido explícito del dueño del proyecto: aunque las subrecetas no cuenten como
  // ingrediente (arriba), siempre debe haber datos propios sobre ellas — en cuántas
  // recetas se usa cada una y qué cantidad total de esa subreceta piden en conjunto.
  // No existe en la app ningún registro de "veces que se preparó/produjo" una receta
  // (no hay lotes de producción, solo fichas técnicas e inventario de ingredientes
  // comprados) — lo más real y verificable que se puede mostrar es el uso DENTRO de
  // otras recetas: `RecipeIngredient.ingredientId` enlaza directo al `Ingredient.id`
  // que syncSubRecipeToIngredient (lib/subrecipe/core.ts) generó para cada subreceta,
  // así que esto no es una aproximación por nombre — es el mismo vínculo que ya usa el
  // costeo en cascada (lib/recalculate.ts) para saber qué recetas recalcular.
  const subRecipeUsage = useMemo(() => {
    const subRecipeIngredients = ingredients.filter((ing) => ing.category === SUBRECIPE_CLASSIFICATION)
    return subRecipeIngredients
      .map((subIng) => {
        let usedInRecipes = 0
        let totalQuantity = 0
        recipes.forEach((r) => {
          const match = (r.ingredients || []).find((ri) => ri.ingredientId === subIng.id)
          if (match) {
            usedInRecipes += 1
            totalQuantity += match.quantity || 0
          }
        })
        return { id: subIng.id, name: subIng.name, unit: subIng.unit, usedInRecipes, totalQuantity }
      })
      .sort((a, b) => b.usedInRecipes - a.usedInRecipes)
  }, [ingredients, recipes])

  const topMarginRecipes = useMemo(
    () =>
      [...recipesWithPricing]
        .sort((a, b) => marginOf(b) - marginOf(a))
        .slice(0, 5),
    [recipesWithPricing],
  )

  const lowMarginRecipes = useMemo(
    () =>
      [...recipesWithPricing]
        .sort((a, b) => marginOf(a) - marginOf(b))
        .slice(0, 5),
    [recipesWithPricing],
  )

  // Ingredientes más usados: en cuántas recetas distintas aparece cada uno.
  const mostUsedIngredients = useMemo(() => {
    const map = new Map<string, number>()
    recipes.forEach((r) => {
      const namesInRecipe = new Set((r.ingredients || []).map((ing) => ing.name).filter(Boolean))
      namesInRecipe.forEach((name) => map.set(name, (map.get(name) || 0) + 1))
    })
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
  }, [recipes])

  // Ingredientes más gastados según inventario: mayor valor total (stock actual × precio) inmovilizado.
  // Precio del envase ÷ su contenido (lib/inventory-value.ts, docs/136).
  // docs/428: los tres valores de inventario de Panorama (total, los de más valor y por categoría)
  // con el método de valoración del negocio (docs/313), igual que Finanzas y «Tus negocios».
  const { user: authUser } = useAuth()
  const guideTab=(searchParams.get("tab")||"panorama")
  useEffect(()=>{if(authUser?.id&&!isLoading&&["panorama","finanzas","planear","personal","proveedores","merma"].includes(guideTab))markGuidanceFact(authUser.id,businessId,"report-tab-"+guideTab)},[authUser?.id,businessId,isLoading,guideTab])
  const guideRecipeIds=useMemo(()=>new Set(recipes.filter(r=>!isExampleRecipeName(r.name)).map(r=>r.id)),[recipes])
  const guideSoldRecipeIds=useMemo(()=>!isLoading?new Set(salesImports.flatMap(imp=>(imp.lines??[]).filter(l=>l.quantity>0&&l.revenue>0&&l.recipeId&&guideRecipeIds.has(l.recipeId)).map(l=>l.recipeId!))):new Set<string>(),[isLoading,salesImports,guideRecipeIds])
  const guideSales=useMemo(()=>!isLoading&&salesImports.some(imp=>(imp.lines??[]).some(l=>l.quantity>0&&l.revenue>0&&l.recipeId&&guideRecipeIds.has(l.recipeId))),[isLoading,salesImports,guideRecipeIds])
  const guideCosts=useMemo(()=>guideSales&&salesImports.some(imp=>(imp.lines??[]).some(l=>l.quantity>0&&l.revenue>0&&l.theoreticalCost>0&&l.recipeId&&guideRecipeIds.has(l.recipeId))),[guideSales,salesImports,guideRecipeIds])
  const guideForecast=useMemo(()=>guideSales&&forecastSales(salesImports,toIsoDate(new Date()),{horizon:7,weeks:4}).some(d=>d.basis.length>=2),[guideSales,salesImports])
  const [valuationMethod] = useValuationMethod(businessId, authUser?.user_metadata as Record<string, unknown> | undefined)
  const packageLookup = useMemo(() => buildPackageContentLookup(ingredients), [ingredients])
  const valuation = useMemo(() => valueInventory(inventoryItems, ingredients, packageLookup), [inventoryItems, ingredients, packageLookup])
  const inventoryTotalValue = valuation.totals[valuationMethod]
  const mostSpentInventoryIngredients = useMemo(() => {
    const byId = new Map(valuation.lines.map((l) => [l.id, l.value[valuationMethod] || 0]))
    return [...inventoryItems]
      .map((item) => ({ ...item, totalValue: byId.get(item.id) || 0 }))
      .filter((item) => item.totalValue > 0)
      .sort((a, b) => b.totalValue - a.totalValue)
      .slice(0, 5)
  }, [inventoryItems, valuation, valuationMethod])

  // Valor de inventario por categoría — en qué categorías está el dinero inmovilizado.
  const inventoryValueByCategory = useMemo(
    () => valueByCategory(inventoryItems, valuation.lines, valuationMethod).slice(0, 6),
    [inventoryItems, valuation, valuationMethod],
  )

  // Ingredientes más caros: mayor precio por unidad de compra.
  const mostExpensiveIngredients = useMemo(
    () =>
      [...realIngredients]
        .filter((ing) => (ing.pricing?.pricePerUnit || 0) > 0)
        .sort((a, b) => (b.pricing?.pricePerUnit || 0) - (a.pricing?.pricePerUnit || 0))
        .slice(0, 5),
    [realIngredients],
  )

  const hasAnyData =
    recipes.length > 0 ||
    ingredients.length > 0 ||
    menuCount > 0 ||
    inventoryStats.totalItems > 0 ||
    purchaseOrdersCount > 0 ||
    salesImportsCount > 0

  return (
    <AuthGuard>
      <div className="flex min-h-screen bg-background">
        <Sidebar />
        <div className="flex-1 overflow-hidden">
          <div className="h-full overflow-y-auto">
            <div className="max-w-7xl mx-auto p-4 md:p-6 lg:p-8 space-y-6">
              <AdviceSignal id="reportes-10" when={guideSales&&seeCosts&&canAccessPanorama===true&&!hasGuidanceFact(authUser?.id,businessId,"report-pdf-generated")} selector='[data-tour="stats-export"]'/>
              <AdviceSignal id="extra-08" when={guideSales&&seeCosts&&canAccessPanorama===true&&hasGuidanceFact(authUser?.id,businessId,"report-full-generated")&&!hasGuidanceFact(authUser?.id,businessId,"report-custom-generated")} selector='[data-tour="stats-export"]'/>
              <AdviceSignal id="reportes-04" when={guideSoldRecipeIds.size>=2&&canAccessFinance===true&&seeCosts&&!hasGuidanceFact(authUser?.id,businessId,"report-tab-finanzas")} selector='#stats-tab-finanzas'/>
              <AdviceSignal id="barra-07" when={guideSoldRecipeIds.size>0&&recipes.some(r=>guideSoldRecipeIds.has(r.id)&&isBeverageRecipe(r))&&canAccessFinance===true&&seeCosts&&!hasGuidanceFact(authUser?.id,businessId,"report-tab-finanzas")} selector='#stats-tab-finanzas'/>
              <AdviceSignal id="reportes-03" when={guideCosts&&seeCosts&&canAccessFinance===true&&!hasGuidanceFact(authUser?.id,businessId,"report-tab-finanzas")} selector='#stats-tab-finanzas'/>
              <AdviceSignal id="reportes-05" when={guideForecast&&canAccessPanorama===true&&!hasGuidanceFact(authUser?.id,businessId,"report-tab-planear")} selector='#stats-tab-planear'/>
              <AdviceSignal id="reportes-08" when={!isLoading&&seeCosts&&ingredients.filter(i=>!i.recipeId&&i.supplier?.trim()&&!isExampleIngredientName(i.name)&&i.pricing?.purchasePrice>0).length>=2&&!hasGuidanceFact(authUser?.id,businessId,"report-tab-proveedores")} selector='#stats-tab-proveedores'/>
              <AdviceSignal id="reportes-09" when={!isLoading&&seeCosts&&ingredients.some(i=>!i.recipeId&&!isExampleIngredientName(i.name)&&i.merma?.enabled&&i.pricing?.purchasePrice>0)&&!hasGuidanceFact(authUser?.id,businessId,"report-tab-merma")} selector='#stats-tab-merma'/>
              <AdviceSignal id="reportes-02" when={!isLoading&&canAccessPanorama===true&&recipes.some(r=>!isExampleRecipeName(r.name))&&salesImports.length>0} selector='[data-tour="stats-overview-cards"]'/>
              <EstadisticasTour canAccessFinance={!!canAccessFinance && seeCosts} canAccessPlan={!!canAccessPanorama} isBusiness={businessId !== "main"} />
              {/* Header */}
              <div className="flex flex-col items-start sm:flex-row sm:items-center gap-2 md:gap-4">
                <Link href={businessId !== "main" ? `/business/${businessId}` : "/dashboard"}>
                  <Button variant="ghost" size="sm" className="gap-2">
                    <ArrowLeft className="h-4 w-4" />
                    <span className="hidden sm:inline">{t("mi_plan_back_to_dashboard")}</span>
                    <span className="sm:hidden">{t("common_back")}</span>
                  </Button>
                </Link>
                <div className="flex items-center gap-3" data-tour="stats-header">
                  <GmReports className="h-8 w-8 shrink-0 text-primary" aria-hidden />
                  <div>
                    <div className="flex items-center gap-2">
                      <h1 className="text-2xl md:text-3xl font-bold text-foreground">{t("estadisticas_title")}</h1>
                      <InfoHint about={t("estadisticas_title")}>{t("estadisticas_subtitle")}</InfoHint>
                    </div>
                  </div>
                </div>
                {!isLoading && seeCosts && <div className="w-full sm:w-auto sm:ml-auto"><ReportExportDialog key={businessId} businessId={businessId} /></div>}
              </div>

              <SalesReportsNav active="/estadisticas" businessId={businessId} />
              {isLoading && loadTimedOut ? (
                <Card className="border-border bg-card"><CardContent className="flex flex-col items-center py-12 gap-3" role="alert">
                  <h3 className="font-bold">{t("estadisticas_toast_load_error_title")}</h3>
                  <p className="text-muted-foreground">{t("estadisticas_toast_load_error_desc")}</p>
                  <Button variant="outline" onClick={retryLoad}>{t("admin_ui_retry")}</Button>
                </CardContent></Card>
              ) : isLoading ? (
                <div className="flex items-center justify-center py-16" role="status">
                  <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
                </div>
              ) : !hasAnyData&&!canServiceTiming ? (
                <Card className="border-border bg-card">
                  <CardContent className="flex flex-col items-center justify-center py-16">
                    <GastrometricsLogo className="h-24 w-24 opacity-[0.08] mb-6" />
                    <h3 className="text-xl font-bold mb-3">{t("estadisticas_empty_title")}</h3>
                    <p className="text-muted-foreground text-center max-w-md">{t("estadisticas_empty_desc")}</p>
                  </CardContent>
                </Card>
              ) : (
                <Tabs
                  defaultValue={["panorama", "finanzas", "planear", ...(businessId !== "main" ? ["personal"] : []), "proveedores", "merma", ...(canServiceTiming?["service-times"]:[])].includes(searchParams.get("tab") || "") ? searchParams.get("tab")! : "panorama"}
                  onValueChange={tab=>{if(authUser?.id)markGuidanceFact(authUser.id,businessId,"report-tab-"+tab)}}
                  className="w-full"
                >
                  <TabsList className="flex h-auto w-full flex-wrap justify-start gap-x-1 gap-y-0 sm:w-fit [&>[role=tab]]:min-h-11 [&>[role=tab]]:min-w-0 [&>[role=tab]]:max-w-full [&>[role=tab]]:whitespace-normal [&>[role=tab]]:break-words">
                    <TabsTrigger id="stats-tab-panorama" value="panorama" className="gap-2">
                      <BarChart3 className="hidden h-4 w-4 sm:block" />
                      {t("estadisticas_tab_panorama")}
                    </TabsTrigger>
                    <TabsTrigger id="stats-tab-finanzas" value="finanzas" className="gap-2">
                      <Wallet className="hidden h-4 w-4 sm:block" />
                      {t("estadisticas_tab_finanzas")}
                    </TabsTrigger>
                    <TabsTrigger id="stats-tab-planear" value="planear" className="gap-2">
                      <GmPlan className="hidden h-4 w-4 sm:block" />
                      {t("estadisticas_tab_planear")}
                    </TabsTrigger>
                    {businessId !== "main" && (
                      <TabsTrigger id="stats-tab-personal" value="personal" className="gap-2">
                        <GmShifts className="hidden h-4 w-4 sm:block" />
                        {t("estadisticas_tab_personal")}
                      </TabsTrigger>
                    )}
                    <TabsTrigger id="stats-tab-proveedores" value="proveedores" className="gap-2">
                      <Truck className="hidden h-4 w-4 sm:block" />
                      {t("estadisticas_tab_proveedores")}
                    </TabsTrigger>
                    <TabsTrigger id="stats-tab-merma" value="merma" className="gap-2">
                      <Scale className="hidden h-4 w-4 sm:block" />
                      {t("estadisticas_tab_merma")}
                    </TabsTrigger>
                    {canServiceTiming&&<TabsTrigger value="service-times" className="gap-2"><Clock className="hidden h-4 w-4 sm:block"/>{t("service_timing_title")}</TabsTrigger>}
                  </TabsList>

                  {canServiceTiming&&authUser?.id&&<TabsContent value="service-times" className="mt-4"><ServiceTimingReport userId={authUser.id} businessId={businessId}/></TabsContent>}
                  <TabsContent value="panorama" className="space-y-6 mt-4">
                  {!hasAnyData?<Card><CardContent className="py-12 text-center"><h3 className="font-semibold">{t("estadisticas_empty_title")}</h3><p className="text-muted-foreground">{t("estadisticas_empty_desc")}</p></CardContent></Card>:<>
                  <div className="flex justify-end">
                    <Button variant="outline" size="sm" onClick={() => setIsPanoramaInfoOpen(true)} className="gap-2">
                      <CircleHelp className="h-4 w-4" />
                      {t("estadisticas_panorama_info_button")}
                    </Button>
                  </div>
                  {/* Overview */}
                  <div className="grid grid-cols-2 gap-x-4 border-t-2 border-foreground lg:grid-cols-4" data-tour="stats-overview-cards">
                    <StatCard label={t("estadisticas_stat_recipes")} value={String(recipes.length)} token="chart-1" />
                    <StatCard
                      label={t("estadisticas_stat_ingredients")}
                      value={String(realIngredients.length)}
                      sub={subRecipeIngredientsCount > 0 ? t("estadisticas_stat_ingredients_subrecipes_note").replace("{count}", String(subRecipeIngredientsCount)) : undefined}
                      token="chart-2"
                    />
                    <StatCard label={t("estadisticas_stat_menus")} value={String(menuCount)} token="chart-6" />
                    <StatCard
                      label={t("estadisticas_stat_purchase_orders")}
                      value={String(purchaseOrdersCount)}
                      sub={seeCosts && purchaseOrdersTotal > 0 ? `${formatCurrency(purchaseOrdersTotal)} ${t("estadisticas_stat_purchase_orders_total_suffix")}` : undefined}
                      token="chart-4"
                    />
                    <StatCard
                      label={t(seeCosts ? "estadisticas_stat_inventory_value" : "inventario_stat_total_products")}
                      value={seeCosts ? formatCurrency(inventoryTotalValue) : String(inventoryStats.totalItems)}
                      sub={seeCosts ? `${inventoryStats.totalItems} ${t("estadisticas_stat_inventory_items_suffix")}` : undefined}
                      token="chart-5"
                    />
                    <StatCard
                      label={t("estadisticas_stat_low_critical_inventory")}
                      value={String(inventoryStats.lowItems + inventoryStats.criticalItems)}
                      sub={`${inventoryStats.criticalItems} ${t(inventoryStats.criticalItems !== 1 ? "estadisticas_critical_plural" : "estadisticas_critical_singular")}`}
                      token="chart-3"
                    />
                    {seeCosts && <>
                    <StatCard
                      label={t("estadisticas_stat_avg_cost_percent")}
                      value={recipesWithPricing.length > 0 ? `${avgCostPercent.toFixed(1)}%` : ""}
                      sub={t("estadisticas_avg_cost_percent_sub")}
                      token="chart-2"
                    />
                    <StatCard
                      label={t("estadisticas_stat_avg_margin")}
                      value={recipesWithPricing.length > 0 ? formatCurrency(avgMargin) : ""}
                      sub={t("estadisticas_avg_margin_sub")}
                      token="chart-1"
                    />
                    </>}
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {/* Recetas por clasificación */}
                    <Card className="border-border bg-card">
                      <CardHeader>
                        <CardTitle className="text-base">{t("estadisticas_recipes_by_classification_title")} {" "}<InfoHint about={t("estadisticas_recipes_by_classification_title")}>{t("estadisticas_recipes_by_classification_desc")}</InfoHint></CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        {recipesByClassification.length === 0 ? (
                          <p className="text-sm text-muted-foreground">{t("estadisticas_no_recipes_yet")}</p>
                        ) : (
                          <>
                            <CategoryPieChart
                              data={recipesByClassification.map(([key, count]): [string, number] => [
                                key === "Sin clasificar"
                                  ? t("recipecard_unclassified")
                                  : getClassificationLabel(key as Classification, language),
                                count,
                              ])}
                            />
                            {recipesByClassification.map(([rawKey, count], i) => {
                              const label =
                                rawKey === "Sin clasificar"
                                  ? t("recipecard_unclassified")
                                  : getClassificationLabel(rawKey as Classification, language)
                              return (
                                <BreakdownBar
                                  key={rawKey}
                                  label={label}
                                  count={count}
                                  total={recipes.length}
                                  token={chartTokens[i % chartTokens.length]}
                                />
                              )
                            })}
                          </>
                        )}
                      </CardContent>
                    </Card>

                    {/* Ingredientes por categoría */}
                    <Card className="border-border bg-card">
                      <CardHeader>
                        <CardTitle className="text-base">{t("estadisticas_ingredients_by_category_title")} {" "}<InfoHint about={t("estadisticas_ingredients_by_category_title")}>{t("estadisticas_ingredients_by_category_desc")}</InfoHint></CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        {ingredientsByCategory.length === 0 ? (
                          <p className="text-sm text-muted-foreground">{t("estadisticas_no_ingredients_yet")}</p>
                        ) : (
                          <>
                            <CategoryPieChart
                              data={ingredientsByCategory.map(([key, count]): [string, number] => [
                                key === "Sin categoría" ? t("estadisticas_uncategorized") : getCategoryLabel(key, language),
                                count,
                              ])}
                            />
                            {ingredientsByCategory.map(([rawKey, count], i) => {
                              const label =
                                rawKey === "Sin categoría" ? t("estadisticas_uncategorized") : getCategoryLabel(rawKey, language)
                              return (
                                <BreakdownBar
                                  key={rawKey}
                                  label={label}
                                  count={count}
                                  total={realIngredients.length}
                                  token={chartTokens[i % chartTokens.length]}
                                />
                              )
                            })}
                          </>
                        )}
                      </CardContent>
                    </Card>

                    {seeCosts && <>
                    {/* Mejor margen */}
                    <Card className="border-border bg-card">
                      <CardHeader>
                        <CardTitle className="text-base flex items-center gap-2">
                                                    {t("estadisticas_best_margin_title")}
                                                    <InfoHint about={t("estadisticas_best_margin_title")}>{t("estadisticas_best_margin_desc")}</InfoHint>
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-2">
                        {topMarginRecipes.length === 0 ? (
                          <p className="text-sm text-muted-foreground">{t("estadisticas_need_priced_recipes")}</p>
                        ) : (
                          topMarginRecipes.map((r) => (
                            <div key={r.id} className="flex items-center justify-between text-sm bg-muted/20 rounded-lg px-3 py-2">
                              <span className="truncate pr-2">{r.name}</span>
                              <span className="font-semibold text-foreground tabular-nums shrink-0">
                                {formatCurrency(marginOf(r))}
                              </span>
                            </div>
                          ))
                        )}
                      </CardContent>
                    </Card>

                    {/* Peor margen */}
                    <Card className="border-border bg-card">
                      <CardHeader>
                        <CardTitle className="text-base flex items-center gap-2">
                                                    {t("estadisticas_lowest_margin_title")}
                                                    <InfoHint about={t("estadisticas_lowest_margin_title")}>{t("estadisticas_lowest_margin_desc")}</InfoHint>
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-2">
                        {lowMarginRecipes.length === 0 ? (
                          <p className="text-sm text-muted-foreground">{t("estadisticas_need_priced_recipes")}</p>
                        ) : (
                          lowMarginRecipes.map((r) => {
                            const margin = marginOf(r)
                            return (
                              <div key={r.id} className="flex items-center justify-between text-sm bg-muted/20 rounded-lg px-3 py-2">
                                <span className="truncate pr-2">{r.name}</span>
                                <span className="flex items-center gap-1.5 shrink-0">
                                  <span className="font-semibold text-foreground tabular-nums">{formatCurrency(margin)}</span>
                                  {margin <= 0 && (
                                    <Badge variant="destructive" className="text-xs">
                                      {t("estadisticas_no_margin_badge")}
                                    </Badge>
                                  )}
                                </span>
                              </div>
                            )
                          })
                        )}
                      </CardContent>
                    </Card>

                    </>}
                    {/* Ingredientes más usados */}
                    <Card className="border-border bg-card">
                      <CardHeader>
                        <CardTitle className="text-base flex items-center gap-2">
                                                    {t("estadisticas_most_used_ingredients_title")}
                                                    <InfoHint about={t("estadisticas_most_used_ingredients_title")}>{t("estadisticas_most_used_ingredients_desc")}</InfoHint>
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-2">
                        {mostUsedIngredients.length === 0 ? (
                          <p className="text-sm text-muted-foreground">{t("estadisticas_add_ingredients_to_recipes")}</p>
                        ) : (
                          <>
                            <ResponsiveContainer width="100%" height={Math.max(180, mostUsedIngredients.length * 28)}>
                              <BarChart
                                data={mostUsedIngredients.map(([name, count]) => ({ name, count }))}
                                layout="vertical"
                                margin={{ left: 8, right: 16 }}
                              >
                                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="hsl(var(--border))" />
                                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                                <YAxis
                                  type="category"
                                  dataKey="name"
                                  width={128}
                                  tick={{ fontSize: 11 }}
                                  tickFormatter={(name: string) => (name.length > 18 ? `${name.slice(0, 17)}…` : name)}
                                />
                                <Tooltip
                                  contentStyle={{ backgroundColor: "hsl(var(--popover))", borderColor: "hsl(var(--border))", borderRadius: 8 }}
                                  labelStyle={{ color: "hsl(var(--popover-foreground))" }}
                                  itemStyle={{ color: "hsl(var(--popover-foreground))" }}
                                />
                                <Bar dataKey="count" fill="hsl(var(--chart-4))" radius={[0, 4, 4, 0]} />
                              </BarChart>
                            </ResponsiveContainer>
                            {mostUsedIngredients.map(([name, count]) => (
                              <div key={name} className="flex items-center justify-between text-sm bg-muted/20 rounded-lg px-3 py-2">
                                <span className="truncate pr-2">{name}</span>
                                <span className="font-semibold text-foreground tabular-nums shrink-0">
                                  {count} {t(count !== 1 ? "estadisticas_recipe_plural" : "estadisticas_recipe_singular")}
                                </span>
                              </div>
                            ))}
                          </>
                        )}
                      </CardContent>
                    </Card>

                    {/* Subrecetas: en cuántas recetas se usa cada una y qué cantidad total
                        piden en conjunto — pedido explícito del dueño del proyecto: que
                        siempre haya datos propios de subrecetas, no solo excluirlas del
                        conteo de ingredientes (ver nota en el useMemo subRecipeUsage). */}
                    {subRecipeUsage.length > 0 && (
                      <Card className="border-border bg-card">
                        <CardHeader>
                          <CardTitle className="text-base flex items-center gap-2">
                                                        {t("estadisticas_subrecipe_usage_title")}
                                                        <InfoHint about={t("estadisticas_subrecipe_usage_title")}>{t("estadisticas_subrecipe_usage_desc")}</InfoHint>
                          </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-2">
                          {subRecipeUsage.map((sub) => (
                            <div key={sub.id} className="flex items-center justify-between text-sm bg-muted/20 rounded-lg px-3 py-2 gap-2">
                              <span className="truncate pr-2">{sub.name}</span>
                              <span className="font-semibold text-foreground tabular-nums shrink-0 text-right">
                                {sub.usedInRecipes > 0 ? (
                                  <>
                                    {sub.usedInRecipes} {t(sub.usedInRecipes !== 1 ? "estadisticas_recipe_plural" : "estadisticas_recipe_singular")}
                                    <span className="text-muted-foreground font-normal">
                                      {" "}
                                      · {sub.totalQuantity} {getUnitLabelFor(sub.unit, language, sub.totalQuantity)}
                                    </span>
                                  </>
                                ) : (
                                  <span className="text-muted-foreground font-normal">{t("estadisticas_subrecipe_not_used")}</span>
                                )}
                              </span>
                            </div>
                          ))}
                        </CardContent>
                      </Card>
                    )}

                    {seeCosts && <>
                    {/* Ingredientes más gastados según inventario */}
                    <Card className="border-border bg-card">
                      <CardHeader>
                        <CardTitle className="text-base flex items-center gap-2">
                                                    {t("estadisticas_most_spent_ingredients_title")}
                                                    <InfoHint about={t("estadisticas_most_spent_ingredients_title")}>{t("estadisticas_most_spent_ingredients_desc")}</InfoHint>
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-2">
                        {mostSpentInventoryIngredients.length === 0 ? (
                          <p className="text-sm text-muted-foreground">{t("estadisticas_register_stock_hint")}</p>
                        ) : (
                          mostSpentInventoryIngredients.map((item) => (
                            <div key={item.id} className="flex items-center justify-between text-sm bg-muted/20 rounded-lg px-3 py-2">
                              <span className="truncate pr-2">{item.name}</span>
                              <span className="font-semibold text-foreground tabular-nums shrink-0">
                                {formatCurrency(item.totalValue)}
                              </span>
                            </div>
                          ))
                        )}
                      </CardContent>
                    </Card>

                    {/* Ingredientes más caros */}
                    <Card className="border-border bg-card">
                      <CardHeader>
                        <CardTitle className="text-base flex items-center gap-2">
                                                    {t("estadisticas_most_expensive_ingredients_title")}
                                                    <InfoHint about={t("estadisticas_most_expensive_ingredients_title")}>{t("estadisticas_most_expensive_ingredients_desc")}</InfoHint>
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-2">
                        {mostExpensiveIngredients.length === 0 ? (
                          <p className="text-sm text-muted-foreground">{t("estadisticas_add_ingredient_prices")}</p>
                        ) : (
                          mostExpensiveIngredients.map((ing) => (
                            <div key={ing.id} className="flex items-center justify-between text-sm bg-muted/20 rounded-lg px-3 py-2">
                              <span className="truncate pr-2">{ing.name}</span>
                              <span className="font-semibold text-foreground tabular-nums shrink-0">
                                {formatUnitPrice(ing.pricing?.pricePerUnit || 0)}/{unitAbbreviations[ing.unit] || ing.unit}
                              </span>
                            </div>
                          ))
                        )}
                      </CardContent>
                    </Card>

                    {/* Valor de inventario por categoría */}
                    <Card className="border-border bg-card">
                      <CardHeader>
                        <CardTitle className="text-base flex items-center gap-2">
                                                    {t("estadisticas_inventory_value_by_category_title")}
                                                    <InfoHint about={t("estadisticas_inventory_value_by_category_title")}>{t("estadisticas_inventory_value_by_category_desc")}</InfoHint>
                        </CardTitle>
                      </CardHeader>
                      <CardContent>
                        {inventoryValueByCategory.length === 0 ? (
                          <p className="text-sm text-muted-foreground">{t("estadisticas_register_stock_hint")}</p>
                        ) : (
                          <CategoryPieChart
                            data={inventoryValueByCategory.map(([key, value]): [string, number] => [
                              key === "Sin categoría" ? t("estadisticas_uncategorized") : getCategoryLabel(key, language),
                              value,
                            ])}
                            valueFormatter={formatCurrency}
                          />
                        )}
                      </CardContent>
                    </Card>
                    </>}
                  </div>

                  {/* Estaciones de trabajo (docs/424): todo dato llega a Reportes (docs/428). */}
                  <StationsReportCard businessId={businessId} items={inventoryItems} ingredients={ingredients} />

                  </>}
                  </TabsContent>

                  <TabsContent value="proveedores" className="mt-4">
                    {seeCosts ? <EstadisticasProveedoresTab businessId={businessId} ingredients={ingredients} orders={purchaseOrders} changes={priceHistory} /> : <p className="py-8 text-center text-sm text-muted-foreground">{t("cost_gate_hidden")}</p>}
                  </TabsContent>

                  <TabsContent value="merma" className="mt-4">
                    <EstadisticasMermaTab businessId={businessId} ingredients={ingredients} orders={purchaseOrders} changes={priceHistory} />
                  </TabsContent>

                  {/* Planear y Personal (docs/322): desde Chef de Partie (docs/332, antes Sous Chef). El
                      presupuesto, dentro de Planear, sigue con Finanzas. Personal, solo en un negocio. */}
                  {(["planear", "personal"] as const).map((tab) =>
                    tab === "personal" && businessId === "main" ? null : (
                      <TabsContent key={tab} value={tab} className="mt-4">
                        {canAccessPanorama ? (
                          tab === "planear" ? <EstadisticasPlanearTab businessId={businessId} /> : <EstadisticasPersonalTab businessId={businessId} />
                        ) : getAccessBlockReason("stats_panorama") === "admin" ? (
                          <AdminRestrictedInline sectionName={t("estadisticas_finance_section_name")} />
                        ) : (
                          <FeatureLockedInline feature="stats_panorama" title={t("plan_locked_title")} description={t("plan_locked_desc")} />
                        )}
                      </TabsContent>
                    ),
                  )}

                  <TabsContent value="finanzas" className="mt-4">
                    {canAccessFinance && !seeCosts ? (
                      <p className="py-8 text-center text-sm text-muted-foreground">{t("cost_gate_hidden")}</p>
                    ) : canAccessFinance ? (
                      <EstadisticasFinanzasTab businessId={businessId} />
                    ) : getAccessBlockReason("stats_finance") === "admin" ? (
                      <AdminRestrictedInline sectionName={t("estadisticas_finance_section_name")} />
                    ) : (
                      <FeatureLockedInline
                        feature="stats_finance"
                        title={t("estadisticas_finance_locked_title")}
                        description={t("estadisticas_finance_locked_desc")}
                      />
                    )}
                  </TabsContent>
                </Tabs>
              )}
            </div>
          </div>
        </div>
      </div>
      <EstadisticasPanoramaInfoDialog seeCosts={seeCosts} open={isPanoramaInfoOpen} onOpenChange={setIsPanoramaInfoOpen} />
    </AuthGuard>
  )
}

// useSearchParams() exige un límite de Suspense para poder prerenderizarse — sin este
// wrapper, `next build` fallaba con "missing-suspense-with-csr-bailout" al generar esta
// página estática (ver docs/19 y docs/20, pendiente de prerenderizado).

const marginOf = (r: Recipe) => unitMarginAmount(r, r.unitPrice || 0, recipeServingCost(r))

export default function EstadisticasPage() {
  return (
    <Suspense fallback={null}>
      <EstadisticasContent />
    </Suspense>
  )
}
