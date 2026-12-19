"use client"

import { useSearchParams } from "next/navigation"
import { AuthGuard } from "@/components/auth-guard"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { InfoHint } from "@/components/info-hint"
import { ArrowLeft } from "lucide-react"
import { Sidebar } from "@/components/sidebar"
import { useAuth } from "@/contexts/auth-context"
import { useLanguage } from "@/contexts/language-context"
import { PdfOrderProcessor } from "@/components/pdf-order-processor"
import { ProcesarOrdenesTour } from "@/components/page-tours"
import { useFeatureAccess, getAccessBlockReason } from "@/lib/plan-access"
import { FeatureLockedPage } from "@/components/feature-locked"
import { AdminRestrictedPage } from "@/components/admin-restricted"

export default function ProcesarOrdenesPage() {
  const searchParams = useSearchParams()
  const businessId = searchParams.get("business")
  const { isLoggedIn } = useAuth()
  const { t } = useLanguage()
  // Crea órdenes de compra de verdad, así que exige lo mismo que /menu-y-compras
  // (docs/134) — antes no revisaba el plan y cualquiera con el enlace podía usarla.
  const canAccessManualOrders = useFeatureAccess("purchase_orders_manual")

  if (!isLoggedIn) return <AuthGuard>{null}</AuthGuard>
  if (canAccessManualOrders === null) {
    return null
  }

  if (!canAccessManualOrders) {
    return getAccessBlockReason("purchase_orders_manual") === "admin" ? (
      <AdminRestrictedPage sectionName={t("procesar_title")} />
    ) : (
      <FeatureLockedPage feature="purchase_orders_manual" title={t("ordenes_locked_title")} description={t("ordenes_locked_desc")} />
    )
  }

  return (
    <div className="flex min-h-screen bg-background">
      <Sidebar />
      <div className="min-w-0 flex-1 p-4 md:p-6 lg:p-8">
        <div className="max-w-[1200px] mx-auto">
          <ProcesarOrdenesTour />
          <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-col items-start sm:flex-row sm:items-center gap-4">
              <Link href={businessId ? `/business/${businessId}` : "/dashboard"}>
                <Button variant="ghost" size="sm" className="gap-2">
                  <ArrowLeft className="h-4 w-4" />
                  {t("common_back")}
                </Button>
              </Link>
              <div data-tour="procesar-header">
                <div className="flex items-center gap-2">
                  <h1 className="text-2xl font-bold md:text-3xl">{t("procesar_title")}</h1>
                  <InfoHint about={t("procesar_title")}>{t("procesar_subtitle")}</InfoHint>
                </div>
              </div>
            </div>
            <Link href={`/menu-y-compras?business=${businessId || ""}`} className="w-full md:w-auto">
              <Button variant="outline" className="w-full md:w-auto">{t("procesar_view_orders")}</Button>
            </Link>
          </div>

          <PdfOrderProcessor businessId={businessId || undefined} />
        </div>
      </div>
    </div>
  )
}
