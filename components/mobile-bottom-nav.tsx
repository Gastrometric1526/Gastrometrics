"use client"

import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { Suspense } from "react"
import { isSalesReportsPath, salesReportsHref, useSalesReportsAccess } from "@/lib/sales-reports-navigation"
import { Lock } from "lucide-react"
import { GmDashboard, GmIngredients, GmInventory, GmMenus, GmRecipes, GmReports, GmTechSheet } from "@/components/icons/gm-icons"
import { cn } from "@/lib/utils"
import { useLanguage } from "@/contexts/language-context"
import { useFeatureAccess, getMinimumPlanForFeature } from "@/lib/plan-access"
import { useToast } from "@/hooks/use-toast"
import { useModuleReveal } from "@/lib/module-reveal"
import { useActiveMembership } from "@/lib/plan-access"

// Barra de navegación inferior en móvil (ver docs/36, prioridad alta #2): antes el
// drawer lateral era el único acceso a la navegación en teléfono, y su botón hamburguesa
// se solapaba con el botón "Volver" de cada pantalla. Estos 5 destinos son los de mayor
// uso — el resto (Ingredientes, Órdenes de Compra, Ficha Técnica, Ajustes...) sigue
// disponible desde el drawer completo.
export function MobileBottomNav() {
  return <Suspense fallback={null}><MobileBottomNavInner /></Suspense>
}
function MobileBottomNavInner() {
  const pathname = usePathname()
  const params = useSearchParams()
  const business = pathname?.match(/^\/business\/([^/]+)/)?.[1] ?? params.get("business")
  const salesReports = useSalesReportsAccess()
  const { t } = useLanguage()
  const { toast } = useToast()
  // Mismo candado visual por plan que components/sidebar.tsx (ver ese archivo para el
  // porqué): "Menús" e "Inventario" son los 2 de los 5 destinos de esta barra que un
  // plan no los incluye necesariamente — null-safe (hidratación) igual que el resto.
  const canAccessMenus = useFeatureAccess("menus")
  const canAccessInventory = useFeatureAccess("inventory")

  const baseItems = [
    { href: "/dashboard", label: t("mobile_nav_inicio"), icon: GmDashboard, locked: false, feature: null },
    { href: "/mis-recetas", label: t("mobile_nav_recetas"), icon: GmRecipes, locked: false, feature: null },
    { href: "/menus", label: t("nav_menus"), icon: GmMenus, locked: canAccessMenus === false, feature: "menus" as const },
    { href: "/inventario", label: t("nav_inventario"), icon: GmInventory, locked: canAccessInventory === false, feature: "inventory" as const },
    { href: salesReports.entry, label: salesReports.sales === false ? t("nav_estadisticas") : salesReports.reports === false ? t("nav_ventas") : t("mobile_nav_numeros"), icon: GmReports, locked: salesReports.locked, feature: "invoices" as const },
  ]
  // Revelación progresiva (docs/145): mientras Menús/Inventario/Reportes no se revelan,
  // su lugar en la barra lo ocupan Ingredientes y Ficha Técnica (lo que toca hacer primero).
  const { active: revealPreviewActive } = useActiveMembership()
  const reveal = useModuleReveal({ disabled: revealPreviewActive })
  const substitutes: (typeof baseItems)[number][] = [
    { href: "/ingredientes", label: t("nav_ingredientes"), icon: GmIngredients, locked: false, feature: null },
    { href: "/ficha-tecnica", label: t("nav_ficha_tecnica"), icon: GmTechSheet, locked: false, feature: null },
  ]
  const items = baseItems.flatMap((item) => (reveal.hidden.has(item.href) ? (substitutes.length ? [substitutes.shift()!] : []) : [item]))

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-40 md:hidden bg-card/95 backdrop-blur-sm border-t border-border flex items-stretch"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      {items.map((item) => {
        const active = pathname === item.href || pathname?.startsWith(`${item.href}/`) || (isSalesReportsPath(item.href) && isSalesReportsPath(pathname))
        const Icon = item.icon

        if (item.locked) {
          const minPlan = item.feature ? getMinimumPlanForFeature(item.feature) : null
          return (
            <button
              key={item.href}
              type="button"
              aria-disabled="true"
              onClick={() =>
                toast({
                  title: t("sidebar_locked_feature_toast_title"),
                  description: minPlan
                    ? t("sidebar_locked_feature_toast_desc").replace("{plan}", minPlan.name)
                    : t("sidebar_locked_feature_toast_desc_generic"),
                })
              }
              className="flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 py-2 min-h-[56px] text-[11px] font-medium text-muted-foreground/50"
            >
              <span className="relative">
                <Icon className="h-5 w-5" />
                <Lock className="h-2.5 w-2.5 absolute -top-0.5 -right-1.5" />
              </span>
              <span className="truncate max-w-full px-0.5">{item.label}</span>
            </button>
          )
        }

        return (
          <Link
            key={item.href}
            href={isSalesReportsPath(item.href) ? salesReportsHref(item.href, business) : business && business !== "main" && ["/mis-recetas", "/menus", "/inventario", "/ingredientes", "/ficha-tecnica"].includes(item.href) ? `${item.href}?business=${encodeURIComponent(business)}` : item.href}
            data-journey-nav={item.href}
            aria-label={isSalesReportsPath(item.href) ? t("nav_sales_reports") : undefined}
            aria-current={active ? "page" : undefined}
            // min-h-[56px]: por encima del mínimo de 44px de objetivo táctil (ver docs/36,
            // prioridad alta #5), con margen para el dedo pulgar en la fila inferior.
            className={cn(
              "flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 py-2 min-h-[56px] text-[11px] font-medium transition-colors",
              active ? "text-primary" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <span className="relative">
              <Icon className="h-5 w-5" />
              {/* Módulo recién desbloqueado (docs/208): punto que late hasta que se visita. */}
              {reveal.fresh.has(item.href) && !active && (
                <span className="absolute -right-1.5 -top-1 h-2 w-2 rounded-full bg-primary animate-pulse" aria-hidden="true" />
              )}
            </span>
            <span className="truncate max-w-full px-0.5">{item.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}
