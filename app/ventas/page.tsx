"use client"

import { NextStepCard } from "@/components/next-step-card"
import { Suspense, useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import Link from "next/link"
import { ArrowLeft, Armchair, UploadCloud, Receipt as ReceiptIcon, ClipboardList, Package } from "lucide-react"
import { GmSales } from "@/components/icons/gm-icons" // ícono propio del módulo (docs/307)
import { InfoHint } from "@/components/info-hint"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { Sidebar } from "@/components/sidebar"
import { AuthGuard } from "@/components/auth-guard"
import { useLanguage } from "@/contexts/language-context"
import { useFeatureAccess, getAccessBlockReason } from "@/lib/plan-access"
import { FeatureLockedPage } from "@/components/feature-locked"
import { AdminRestrictedPage } from "@/components/admin-restricted"
import { ManualSalesTab } from "@/components/manual-sales-tab"
import { POSSalesImportDialog } from "@/components/pos-sales-import-dialog"
import { SalesHistoryBreakdown } from "@/components/sales-history-breakdown"
import { FacturasPanel } from "@/components/facturas-panel"
import { ProductsPanel } from "@/components/products-panel"
import { useCanSeeCosts } from "@/components/cost-gate"
import { VentasTour } from "@/components/page-tours"
import { ensureSellablesLoaded, getSellableRecipes } from "@/lib/storage/products"
import { getMenus, ensureMenusLoaded } from "@/lib/menus"
import { getSalesImports, ensureSalesImportsLoaded } from "@/lib/storage/sales-imports"
import type { Recipe } from "@/types/recipe"
import type { Menu } from "@/lib/types/menus"
import type { SalesImport } from "@/types/sales-import"

// Ventas como módulo propio — pedido explícito del dueño del proyecto: "lo de pos
// manual y importacion pueden ser su propio boton y modulo propio" (en vez de vivir
// como una pestaña más adentro de Estadísticas). Desde esta sesión, Facturas
// (components/facturas-panel.tsx, antes su propia página `/facturas`) también vive
// acá como pestaña — pedido explícito posterior del dueño del proyecto: "creo que lo
// de invoice debería estar en lo de ventas, creo que eso tendría más sentido" (ambas
// son formas de registrar una venta real). El ANÁLISIS (food cost real, Menu
// Engineering, P&L) sigue viviendo en Estadísticas → Finanzas a propósito, no se
// duplica: esta página es donde se CARGA una venta (manual, POS o factura), esa es
// donde se LEE qué significa.
export default function VentasPage() {
  return (
    <Suspense fallback={null}>
      <VentasPageInner />
    </Suspense>
  )
}

function VentasPageInner() {
  const searchParams = useSearchParams()
  const businessId = searchParams.get("business") || "main"
  const { t } = useLanguage()
  // Productos sin receta (docs/438): los arma quien ve costos.
  const canEditProducts = useCanSeeCosts()
  const canAccessManualSales = useFeatureAccess("manual_sales")
  const canAccessFinance = useFeatureAccess("stats_finance")
  const canAccessInvoices = useFeatureAccess("invoices")
  // Historial y «Detalle por mesas»: permiso propio de Equipo (docs/216).
  const canSeeSalesHistory = useFeatureAccess("sales_history")
  // Cuadre de caja: permiso propio de Equipo (docs/217).
  const canCashUp = useFeatureAccess("cash_up")
  // POS propio (docs/268), desde Sous Chef.
  const canAccessPos = useFeatureAccess("pos")

  const [recipes, setRecipes] = useState<Recipe[]>([])
  const [menus, setMenus] = useState<Menu[]>([])
  const [salesImports, setSalesImports] = useState<SalesImport[]>([])
  const [isImportOpen, setIsImportOpen] = useState(false)

  useEffect(() => {
    ensureSellablesLoaded(businessId).then(() => setRecipes(getSellableRecipes(businessId)))
    ensureMenusLoaded(businessId).then(() => setMenus(getMenus(businessId)))
    ensureSalesImportsLoaded(businessId).then(() => setSalesImports(getSalesImports(businessId)))
  }, [businessId])

  const handleImported = (imp: SalesImport) => {
    setIsImportOpen(false)
    setSalesImports((prev) => [imp, ...prev])
  }

  if (canAccessManualSales === null || canAccessFinance === null || canAccessInvoices === null || canSeeSalesHistory === null) {
    return null
  }

  if (!canAccessManualSales && !canAccessFinance && !canAccessInvoices && !canSeeSalesHistory) {
    return getAccessBlockReason("invoices") === "admin" ? (
      <AdminRestrictedPage sectionName={t("nav_ventas")} />
    ) : (
      <FeatureLockedPage
        feature="invoices"
        title={t("ventas_locked_title")}
        description={t("ventas_locked_desc")}
      />
    )
  }

  // Si el registro/importación de ventas está bloqueado pero Facturas no, entra
  // directo a esa pestaña — una cuenta Home Cook (solo "invoices") nunca vería nada
  // útil si el default fuera "registrar". El query param ?tab= (usado por el enlace
  // desde Finanzas y por la redirección de /facturas) siempre gana sobre esto.
  const defaultTab =
    ["registrar", "facturas", ...(canEditProducts ? ["productos"] : [])].includes(searchParams.get("tab") || "")
      ? searchParams.get("tab")!
      : canAccessManualSales || canAccessFinance || canSeeSalesHistory
        ? "registrar"
        : "facturas"

  return (
    <AuthGuard>
      <div className="flex min-h-screen bg-background">
        <Sidebar />
        <div className="flex-1 overflow-hidden">
          <div className="h-full overflow-y-auto">
            <div className="max-w-7xl mx-auto p-4 md:p-6 lg:p-8 space-y-6">
              <div className="flex items-center gap-2 md:gap-4" data-tour="ventas-header">
                <Link href={businessId !== "main" ? `/business/${businessId}` : "/dashboard"}>
                  <Button variant="ghost" size="sm" className="gap-2">
                    <ArrowLeft className="h-4 w-4" />
                    <span className="hidden sm:inline">{t("mi_plan_back_to_dashboard")}</span>
                  </Button>
                </Link>
                <div className="flex items-center gap-3">
                  <GmSales className="h-8 w-8 shrink-0 text-primary" aria-hidden />
                  <div>
                    <div className="flex items-center gap-2">
                      <h1 className="text-2xl md:text-3xl font-bold text-foreground">{t("nav_ventas")}</h1>
                      <InfoHint about={t("nav_ventas")}>{t("nav_ventas_desc")}</InfoHint>
                    </div>
                  </div>
                </div>
              </div>

              <NextStepCard place="sales" businessId={businessId} />

              <Tabs defaultValue={defaultTab} className="w-full">
                <TabsList className="max-w-full overflow-x-auto no-scrollbar">
                  <TabsTrigger id="ventas-tab-registrar" value="registrar" className="gap-1.5 px-2 sm:gap-2 sm:px-3">
                    <ClipboardList className="h-4 w-4" />
                    {t("ventas_tab_registrar")}
                  </TabsTrigger>
                  <TabsTrigger id="ventas-tab-facturas" value="facturas" className="gap-1.5 px-2 sm:gap-2 sm:px-3">
                    <ReceiptIcon className="h-4 w-4" />
                    {t("nav_facturas")}
                  </TabsTrigger>
                  {canEditProducts && (
                    <TabsTrigger id="ventas-tab-productos" value="productos" className="gap-1.5 px-2 sm:gap-2 sm:px-3">
                      <Package className="h-4 w-4" />
                      {t("products_title")}
                    </TabsTrigger>
                  )}
                </TabsList>

                <TabsContent value="registrar" className="space-y-6 mt-4">
                  {canAccessManualSales || canAccessFinance || canSeeSalesHistory ? (
                    <>
                      {/* POS propio (docs/268): lo cobrado ahí entra a este registro del día. */}
                      <Card>
                        <CardHeader className="flex flex-col gap-3 space-y-0 sm:flex-row sm:items-center sm:justify-between">
                          <div>
                            <CardTitle className="text-base">{t("ventas_pos_own_title")} {" "}<InfoHint about={t("ventas_pos_own_title")}>{t("ventas_pos_own_desc")}</InfoHint></CardTitle>
                          </div>
                          <Link href={businessId !== "main" ? `/salon?business=${businessId}` : "/salon"} className="shrink-0">
                            <Button variant="outline" className="gap-2">
                              <Armchair className="h-4 w-4" />
                              {t("ventas_pos_own_open")}
                            </Button>
                          </Link>
                        </CardHeader>
                      </Card>

                      {canAccessFinance && (
                        <Card>
                          <CardHeader className="flex flex-col gap-3 space-y-0 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <CardTitle className="text-base">{t("ventas_pos_section_title")} {" "}<InfoHint about={t("ventas_pos_section_title")}>{t("ventas_pos_section_desc")}</InfoHint></CardTitle>
                            </div>
                            <Button variant="outline" onClick={() => setIsImportOpen(true)} className="gap-2 shrink-0">
                              <UploadCloud className="h-4 w-4" />
                              {t("finanzas_import_button")}
                            </Button>
                          </CardHeader>
                        </Card>
                      )}

                      {canAccessManualSales && <ManualSalesTab businessId={businessId} onSalesChanged={setSalesImports} showInsights={canSeeSalesHistory} canCashUp={canCashUp === true} />}

                      {canSeeSalesHistory && <SalesHistoryBreakdown salesImports={salesImports} recipes={recipes} menus={menus} businessId={businessId} />}
                    </>
                  ) : (
                    getAccessBlockReason("manual_sales") !== "admin" && (
                      <Card>
                        <CardContent className="py-10 text-center space-y-2">
                          <p className="font-medium text-foreground">{t("estadisticas_ventas_locked_title")}</p>
                          <p className="text-sm text-muted-foreground">{t("estadisticas_ventas_locked_desc")}</p>
                        </CardContent>
                      </Card>
                    )
                  )}
                </TabsContent>

                <TabsContent value="facturas" className="mt-4">
                  <FacturasPanel businessId={businessId} />
                </TabsContent>

                {canEditProducts && (
                  <TabsContent value="productos" className="mt-4">
                    <ProductsPanel businessId={businessId} />
                  </TabsContent>
                )}
              </Tabs>
              {(canAccessManualSales || canAccessFinance || canSeeSalesHistory) && <VentasTour />}
            </div>
          </div>
        </div>
      </div>

      <POSSalesImportDialog
        open={isImportOpen}
        onOpenChange={setIsImportOpen}
        businessId={businessId}
        recipes={recipes}
        onImported={handleImported}
      />
    </AuthGuard>
  )
}
