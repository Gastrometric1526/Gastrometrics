"use client"

import { NextStepCard } from "@/components/next-step-card"
import { Suspense } from "react"
import { useSearchParams } from "next/navigation"
import Link from "next/link"
import { ArrowLeft, Receipt as ReceiptIcon, ClipboardList, Package } from "lucide-react"
import { GmSales } from "@/components/icons/gm-icons" // ícono propio del módulo (docs/307)
import { InfoHint } from "@/components/info-hint"
import { Button } from "@/components/ui/button"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { Sidebar } from "@/components/sidebar"
import { AuthGuard } from "@/components/auth-guard"
import { useAuth } from "@/contexts/auth-context"
import { SalesReportsNav } from "@/components/sales-reports-nav"
import { useLanguage } from "@/contexts/language-context"
import { useFeatureAccess, getAccessBlockReason } from "@/lib/plan-access"
import { FeatureLockedPage } from "@/components/feature-locked"
import { AdminRestrictedPage } from "@/components/admin-restricted"
import { SalesRegistration } from "@/components/sales-registration"
import { FacturasPanel } from "@/components/facturas-panel"
import { ProductsPanel } from "@/components/products-panel"
import { useCanSeeCosts } from "@/components/cost-gate"
import { VentasTour } from "@/components/page-tours"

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
  const { user, authChecked, isLoggedIn } = useAuth()
  if (!authChecked || !isLoggedIn || !user) return <AuthGuard>{null}</AuthGuard>
  return <ScopedVentas key={JSON.stringify([user.id, businessId])} businessId={businessId} guidanceUserId={user.id} />
}

function ScopedVentas({ businessId,guidanceUserId }: { businessId: string;guidanceUserId:string }) {
  const searchParams = useSearchParams()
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
  // POS propio: Express desde Chef de Partie, profesional desde Sous Chef.
  const canAccessPos = useFeatureAccess("pos")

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
  const tabs = [...(canAccessManualSales || canAccessFinance || canSeeSalesHistory ? ["registrar"] : []), ...(canAccessInvoices ? ["facturas"] : []), ...(canEditProducts ? ["productos"] : [])]
  const defaultTab =
    tabs.includes(searchParams.get("tab") || "")
      ? searchParams.get("tab")!
      : tabs[0] ?? "registrar"

  return (
    <AuthGuard>
      <div className="flex min-h-screen bg-background">
        <Sidebar />
        <div className="flex-1 overflow-hidden">
          <div className="h-full overflow-y-auto">
            <div className="max-w-7xl mx-auto p-4 md:p-6 lg:p-8 space-y-5">
              <div className="flex flex-wrap items-center gap-2 md:gap-4" data-tour="ventas-header">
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

              <SalesReportsNav active="/ventas" businessId={businessId} />
              <NextStepCard place="sales" businessId={businessId} />

              <Tabs key={defaultTab} defaultValue={defaultTab} className="w-full">
                <TabsList className="flex h-auto w-full flex-wrap justify-start gap-x-1 gap-y-0 sm:w-fit [&>[role=tab]]:min-h-11 [&>[role=tab]]:min-w-0 [&>[role=tab]]:max-w-full [&>[role=tab]]:whitespace-normal [&>[role=tab]]:break-words">
                  {tabs.includes("registrar") && <TabsTrigger id="ventas-tab-registrar" value="registrar" className="gap-1.5 px-2 sm:gap-2 sm:px-3">
                    <ClipboardList className="h-4 w-4" />
                    {t("ventas_tab_registrar")}
                  </TabsTrigger>}
                  {tabs.includes("facturas") && <TabsTrigger id="ventas-tab-facturas" value="facturas" className="gap-1.5 px-2 sm:gap-2 sm:px-3">
                    <ReceiptIcon className="h-4 w-4" />
                    {t("nav_facturas")}
                  </TabsTrigger>}
                  {tabs.includes("productos") && (
                    <TabsTrigger id="ventas-tab-productos" value="productos" className="gap-1.5 px-2 sm:gap-2 sm:px-3">
                      <Package className="h-4 w-4" />
                      {t("products_title")}
                    </TabsTrigger>
                  )}
                </TabsList>

                {tabs.includes("registrar") && <TabsContent value="registrar" className="space-y-6 mt-4">
                  <SalesRegistration
                    guidanceUserId={guidanceUserId}
                    businessId={businessId}
                    canAccessPos={canAccessPos === true}
                    canImport={canAccessFinance === true}
                    canRecord={canAccessManualSales === true}
                    canSeeHistory={canSeeSalesHistory === true}
                    canCashUp={canCashUp === true}
                  />
                </TabsContent>}

                {tabs.includes("facturas") && <TabsContent value="facturas" className="mt-4">
                  <FacturasPanel businessId={businessId} />
                </TabsContent>}

                {tabs.includes("productos") && (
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

    </AuthGuard>
  )
}
