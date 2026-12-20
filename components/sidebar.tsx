"use client"

import { resetHints } from "@/lib/hints"
import { EMPTY_JOURNEY, JOURNEY_PAUSED_KEY, chaptersForRoute, readJourney, replayModule, restartJourney, writeJourney } from "@/lib/journey"
import { effectiveMemberFeatures } from "@/lib/team-access"
import { Suspense, useState, useEffect, useRef } from "react"
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { useIsMobile } from "@/hooks/use-mobile"
import { Button } from "@/components/ui/button"
import { GastrometricsLogo } from "@/components/gastrometrics-logo"
import { MobileBottomNav } from "@/components/mobile-bottom-nav"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { cn } from "@/lib/utils"
import {
  Menu,
  X,
  Settings,
  LogOut,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Sparkles,
} from "lucide-react"
import { useAuth } from "@/contexts/auth-context"
import { saveAccountSkip } from "@/lib/journey-account"
import { useLanguage } from "@/contexts/language-context"
import { SettingsDialog } from "@/components/settings-dialog"
import { useTheme } from "next-themes"
import { useToast } from "@/hooks/use-toast"
import type { Business } from "@/types/business"
import { useAllBusinesses } from "@/lib/storage/businesses"
import {
  getCurrentPlan,
  useFeatureAccess,
  useActiveMembership,
  useTeamPreview,
  getMinimumPlanForFeature,
} from "@/lib/plan-access"
import type { FeatureKey } from "@/lib/plans"
import { Lock } from "lucide-react"
// Íconos propios de cada módulo (docs/307): no se usan íconos de stock para los módulos.
import { GmBusinesses, GmDashboard, GmIngredients, GmInventory, GmInvite, GmMenus, GmMep, GmPos, GmPurchase, GmRecipes, GmReports, GmSales, GmTeam, GmTechSheet } from "@/components/icons/gm-icons"
import { useModuleReveal } from "@/lib/module-reveal"
import { PlanCountdownChip, PlanCountdownDot } from "@/components/plan-countdown-chip"
import { ModuleUnlockDialog } from "@/components/module-unlock-dialog"

/**
 * Lista de módulos de la app (con candado por plan y filtro de Vista previa de Equipo). Es la
 * única fuente: el menú lateral, las Acciones Rápidas del Dashboard y los módulos de cada negocio
 * (docs/203) la usan, para que un módulo nuevo aparezca en todos lados a la vez.
 */
export function useNavigationItems() {
  const { t } = useLanguage()
  const canAccessTeam = useFeatureAccess("team")
  const { active: previewActive, member: previewMember } = useActiveMembership()

  // Candados por plan visibles en el propio sidebar (a diferencia del resto del
  // gating, que hasta ahora solo bloqueaba DESPUÉS de navegar — ver FeatureLockedPage
  // en cada página). Un booleano por feature, con el mismo patrón "null hasta montar"
  // ya usado por canAccessTeam para no arriesgar un mismatch de hidratación en un
  // plan pago (ver lib/plan-access.ts). Mientras sea null, el ítem se trata como NO
  // bloqueado (evita el parpadeo "candado que desaparece" en el primer render).
  const canAccessInventory = useFeatureAccess("inventory")
  const canAccessMenus = useFeatureAccess("menus")
  const canAccessPurchaseOrdersManual = useFeatureAccess("purchase_orders_manual")
  const canAccessPurchaseOrdersAuto = useFeatureAccess("purchase_orders_auto")
  const canAccessStatsPanorama = useFeatureAccess("stats_panorama")
  const canAccessInvoices = useFeatureAccess("invoices")
  const canAccessManualSalesNav = useFeatureAccess("manual_sales")
  const canAccessFinanceNav = useFeatureAccess("stats_finance")
  // POS propio (docs/268), desde Sous Chef.
  // Home Cook entra a /salon solo para Encargos y cotizaciones (docs/457).
  const canPosOnly = useFeatureAccess("pos")
  const canBookings = useFeatureAccess("bookings")
  const canAccessPos = canPosOnly === null || canBookings === null ? null : canPosOnly || canBookings

  const lockedByHref: Record<string, { locked: boolean; feature: FeatureKey }> = {
    "/inventario": { locked: canAccessInventory === false, feature: "inventory" },
    "/menus": { locked: canAccessMenus === false, feature: "menus" },
    "/menu-y-compras": {
      locked: canAccessPurchaseOrdersManual === false && canAccessPurchaseOrdersAuto === false,
      feature: "purchase_orders_manual",
    },
    "/estadisticas": { locked: canAccessStatsPanorama === false, feature: "stats_panorama" },
    // Facturas ya no es su propia entrada de navegación (pedido explícito del dueño
    // del proyecto: "creo que lo de invoice debería estar en lo de ventas") — ahora
    // vive como pestaña dentro de /ventas (ver app/ventas/page.tsx), así que su
    // candado se fusiona acá: la página está bloqueada solo si la cuenta no tiene
    // NINGUNA de las tres funciones que puede desbloquear algo ahí adentro.
    // "invoices" es la representativa para el mensaje de "disponible desde tal plan"
    // porque es la que desbloquea con el plan más bajo (Home Cook).
    "/ventas": {
      locked: canAccessManualSalesNav === false && canAccessFinanceNav === false && canAccessInvoices === false,
      feature: "invoices",
    },
  }

  const items = [
    { title: t("nav_dashboard"), href: "/dashboard", icon: GmDashboard, description: t("nav_dashboard_desc"), locked: false, feature: null as FeatureKey | null },
    { title: t("nav_ficha_tecnica"), href: "/ficha-tecnica", icon: GmTechSheet, description: t("nav_ficha_tecnica_desc"), locked: false, feature: null as FeatureKey | null },
    { title: t("nav_mis_recetas"), href: "/mis-recetas", icon: GmRecipes, description: t("nav_mis_recetas_desc"), locked: false, feature: null as FeatureKey | null },
    { title: t("nav_ingredientes"), href: "/ingredientes", icon: GmIngredients, description: t("nav_ingredientes_desc"), locked: false, feature: null as FeatureKey | null },
    { title: t("nav_inventario"), href: "/inventario", icon: GmInventory, description: t("nav_inventario_desc"), locked: lockedByHref["/inventario"].locked, feature: lockedByHref["/inventario"].feature as FeatureKey | null },
  ]

  // Equipo va justo después de Inventario. Desde docs/133 lo desbloquea también Sous
  // Chef (plan que sí se puede comprar), así que se muestra con candado como el resto
  // de los módulos bloqueados en vez de ocultarse. Mientras canAccessTeam es null
  // (antes de hidratar) no lleva candado, mismo criterio que lockedByHref arriba.
  items.push({
    title: t("nav_equipo"),
    href: "/equipo",
    icon: GmTeam,
    description: t("nav_equipo_desc"),
    locked: canAccessTeam === false,
    feature: "team" as FeatureKey | null,
  })

  items.push(
    { title: t("nav_menus"), href: "/menus", icon: GmMenus, description: t("nav_menus_desc"), locked: lockedByHref["/menus"].locked, feature: lockedByHref["/menus"].feature as FeatureKey | null },
    // MEP — mise en place de cada menú (docs/202): mismo permiso y plan que Menús.
    { title: t("nav_mep"), href: "/mep", icon: GmMep, description: t("nav_mep_desc"), locked: lockedByHref["/menus"].locked, feature: lockedByHref["/menus"].feature as FeatureKey | null },
    {
      title: t("nav_ordenes_compra"),
      href: "/menu-y-compras",
      icon: GmPurchase,
      description: t("nav_ordenes_compra_desc"),
      locked: lockedByHref["/menu-y-compras"].locked,
      feature: lockedByHref["/menu-y-compras"].feature as FeatureKey | null,
    },
    {
      title: t("nav_salon"),
      href: "/salon",
      icon: GmPos,
      description: t("nav_salon_desc"),
      locked: canAccessPos === false,
      feature: "pos" as FeatureKey | null,
    },
    {
      title: t("nav_ventas"),
      href: "/ventas",
      icon: GmSales,
      description: t("nav_ventas_desc"),
      locked: lockedByHref["/ventas"].locked,
      feature: lockedByHref["/ventas"].feature as FeatureKey | null,
    },
    { title: t("nav_estadisticas"), href: "/estadisticas", icon: GmReports, description: t("nav_estadisticas_desc"), locked: lockedByHref["/estadisticas"].locked, feature: lockedByHref["/estadisticas"].feature as FeatureKey | null },
    { title: t("nav_negocios"), href: "/negocios", icon: GmBusinesses, description: t("nav_negocios_desc"), locked: false, feature: null },
    // Referidos (docs/179): atajo a su sección en Mi Plan (docs/181); de la cuenta, nunca de un
    // invitado de equipo (se filtra abajo).
    { title: t("nav_invita"), href: "/mi-plan#invita", icon: GmInvite, description: t("nav_invita_desc"), locked: false, feature: null },
  )

  // Vista previa de Equipo del dueño, o sesión real de un invitado (ver
  // useActiveMembership en lib/plan-access.ts): filtra la navegación a exactamente lo
  // que esa persona tiene permitido, en vez de mostrar TODO lo que el plan real de la
  // cuenta desbloquea. "Dashboard" y "Negocios" no corresponden a ningún FeatureKey —
  // dependen del alcance (scope) asignado: solo ven el dashboard principal (y el
  // listado de negocios) si su acceso es "Dashboard principal", nunca si su acceso es
  // a un negocio específico.
  if (previewActive && previewMember) {
    const hasScopeDashboard = previewMember.scope === "dashboard"
    const allowed = new Set(effectiveMemberFeatures(previewMember.allowedFeatures))
    const hrefFeatureMap: Record<string, FeatureKey[]> = {
      "/ficha-tecnica": ["recipes"],
      "/mis-recetas": ["recipes"],
      "/ingredientes": ["ingredients"],
      "/inventario": ["inventory"],
      "/menus": ["menus"],
      "/mep": ["mep"],
      "/menu-y-compras": ["purchase_orders_manual", "purchase_orders_auto"],
      "/estadisticas": ["stats_panorama", "stats_finance"],
      "/ventas": ["manual_sales", "stats_finance", "invoices", "sales_history"],
      "/salon": ["pos", "bookings"],
      // Delegable desde docs/75 — un miembro con la función 'team' habilitada
      // también puede gestionar el equipo (ver supabase/migrations/
      // 0015_team_delegate_management.sql para el porqué hacía falta una migración,
      // no solo esto).
      "/equipo": ["team"],
    }
    return items
      .filter((item) => {
        if (item.href === "/dashboard" || item.href === "/negocios") return hasScopeDashboard
        if (item.href === "/mi-plan#invita") return false
        const required = hrefFeatureMap[item.href]
        if (!required) return true
        return required.some((f) => allowed.has(f))
      })
      // El candado visual de arriba mide el plan de LA CUENTA — no aplica a una
      // sesión de equipo (esa se rige por allowedFeatures, no por plan; lo que no
      // le está permitido a esta persona ya quedó fuera del filtro de arriba, no
      // se le muestra "apagado").
      .map((item) => ({ ...item, locked: false }))
  }

  return items
}

/** Módulos que trabajan con el negocio elegido (se les pasa ?business=). */
export const BUSINESS_ROUTES = [
  "/ficha-tecnica",
  "/mis-recetas",
  "/ingredientes",
  "/inventario",
  "/menus",
  "/mep",
  "/menu-y-compras",
  "/estadisticas",
  "/ventas",
  // El POS trabaja siempre dentro de un negocio (docs/276).
  "/salon",
]

const getContextualHref = (baseHref: string, businessId: string | null) => {
  // Si estamos dentro del contexto de un negocio específico, mantenerlo al navegar
  // por el sidebar. El id puede venir de la ruta (/business/{id}) o, una vez ya
  // dentro de una pantalla de negocio, del query param ?business= que usa cada
  // una de esas pantallas (ver app/ficha-tecnica/page.tsx, etc.) — antes solo se
  // leía de la ruta, así que el contexto se perdía en el primer click del sidebar
  // hecho desde dentro de, por ejemplo, /ficha-tecnica?business=xxx.
  if (!businessId || businessId === "main") return baseHref

  // Rutas que tienen contexto de negocio: la app usa rutas planas (no anidadas)
  // con el negocio pasado por query param ?business=, tal como lo consume cada
  // pantalla. "Dashboard" y "Negocios" quedan siempre fuera de este contexto a
  // propósito: son el dashboard principal y la lista de negocios, comparten uno
  // solo entre todos los negocios.
  if (BUSINESS_ROUTES.includes(baseHref)) {
    return `${baseHref}?business=${businessId}`
  }
  return baseHref
}

// BUG CORREGIDO: useSearchParams() (leído más abajo para conservar ?business= al
// navegar, ver getContextualHref) exige un límite de Suspense por encima para poder
// pre-renderizarse estáticamente — sin él, `next build` fallaba en cualquier página
// donde el primer render (antes de que se resuelva el estado de auth) ya montara
// <Sidebar />, como /negocios, /signup y /signup/payment. Se envuelve aquí, una sola
// vez, en vez de en cada página que use el sidebar.
export function Sidebar() {
  return (
    <Suspense fallback={null}>
      <SidebarInner />
    </Suspense>
  )
}

function SidebarInner() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const businessPathMatch = pathname.match(/^\/business\/([^/]+)/)
  const currentBusinessId = businessPathMatch ? businessPathMatch[1] : searchParams.get("business")
  const { user, logout } = useAuth()
  const { t } = useLanguage()
  const allNavigationItems = useNavigationItems()
  // Revelación progresiva (docs/145): los módulos avanzados aparecen al crear recetas.
  // No aplica a la Vista previa de Equipo ni a un miembro invitado.
  const { active: revealPreviewActive } = useActiveMembership()
  const reveal = useModuleReveal({ disabled: revealPreviewActive })
  const navigationItems = allNavigationItems.filter((item) => !reveal.hidden.has(item.href))
  const hiddenModuleCount = allNavigationItems.length - navigationItems.length
  const { active: previewActive } = useTeamPreview()
  const { theme, setTheme } = useTheme()
  const [isCollapsed, setIsCollapsed] = useState(true) // Comienza colapsado por defecto
  const [isMobileOpen, setIsMobileOpen] = useState(false)
  const businesses = useAllBusinesses()
  const [currentPlanName, setCurrentPlanName] = useState("Foodie")
  const isMobile = useIsMobile()
  // BUG CORREGIDO: "colapsado" (solo íconos, w-16) es una preferencia de escritorio —
  // en móvil el sidebar es un drawer superpuesto que se abre/cierra completo, nunca un
  // riel angosto. Como isCollapsed arranca en true por defecto, sin esto el drawer
  // móvil se abría mostrando solo íconos sin texto (nombres de módulos invisibles),
  // el mismo problema que el tour guiado ya tenía que evitar a mano (ver más abajo).
  // effectiveCollapsed es lo que de verdad controla el render; isCollapsed/setIsCollapsed
  // siguen siendo la preferencia real del usuario en escritorio, sin tocar.
  const effectiveCollapsed = isCollapsed && !isMobile

  // docs/371: en el celular hay barra superior; el contenido baja con esta clase (globals.css).
  useEffect(() => {
    document.documentElement.classList.add("has-app-bar")
    return () => document.documentElement.classList.remove("has-app-bar")
  }, [])


  // Persistir estado del sidebar
  useEffect(() => {
    const savedState = localStorage.getItem("sidebar-collapsed")
    if (savedState !== null) {
      setIsCollapsed(JSON.parse(savedState))
    }
  }, [])

  // Indicador de plan actual en el sidebar — se actualiza en vivo si el usuario
  // "compra" un plan (ver app/signup/payment/page.tsx) sin recargar la página.
  useEffect(() => {
    setCurrentPlanName(getCurrentPlan().name)
    const onPlanChanged = () => setCurrentPlanName(getCurrentPlan().name)
    window.addEventListener("planChanged", onPlanChanged)
    return () => window.removeEventListener("planChanged", onPlanChanged)
  }, [])

  const forcedByTourRef = useRef(false)
  const stateBeforeTourRef = useRef<{ collapsed: boolean; mobileOpen: boolean } | null>(null)

  useEffect(() => {
    if (forcedByTourRef.current) return
    localStorage.setItem("sidebar-collapsed", JSON.stringify(isCollapsed))
  }, [isCollapsed])

  // El tour guiado (components/onboarding-tour.tsx) necesita el sidebar expandido
  // (y abierto en móvil) para poder señalar cada sección por su nombre — sin esto
  // solo se verían íconos sueltos de 16px. Se restaura el estado real del usuario
  // al terminar, sin persistir el forzado como si fuera su preferencia.
  useEffect(() => {
    const handler = (e: Event) => {
      const active = (e as CustomEvent<{ active: boolean }>).detail?.active
      if (active) {
        setIsCollapsed((current) => {
          setIsMobileOpen((currentMobile) => {
            stateBeforeTourRef.current = { collapsed: current, mobileOpen: currentMobile }
            // No se fuerza abierto acá: en móvil el drawer es a pantalla completa y
            // taparía el resto de los pasos del tour (que resaltan cosas de la página,
            // no del sidebar). El listener de "gm:tour:step" de abajo lo abre solo
            // durante el paso "sidebar" y lo cierra en todos los demás.
            return currentMobile
          })
          forcedByTourRef.current = true
          return false
        })
      } else {
        forcedByTourRef.current = false
        if (stateBeforeTourRef.current) {
          setIsCollapsed(stateBeforeTourRef.current.collapsed)
          setIsMobileOpen(stateBeforeTourRef.current.mobileOpen)
          stateBeforeTourRef.current = null
        }
      }
    }
    window.addEventListener("gm:tour", handler)
    return () => window.removeEventListener("gm:tour", handler)
  }, [])

  // Abre el drawer móvil SOLO mientras el paso resaltado es el del sidebar mismo — ver
  // el comentario de arriba y components/onboarding-tour.tsx/page-tour.tsx (onStepChange).
  useEffect(() => {
    const handler = (e: Event) => {
      if (!forcedByTourRef.current) return
      if (window.innerWidth >= 768) return
      const selector = (e as CustomEvent<{ selector: string | null }>).detail?.selector
      // También los pasos que señalan un módulo del menú (tutorial de plan nuevo, docs/157).
      setIsMobileOpen(selector === '[data-tour="sidebar"]' || !!selector?.startsWith('[data-tour="nav-'))
    }
    window.addEventListener("gm:tour:step", handler)
    return () => window.removeEventListener("gm:tour:step", handler)
  }, [])

  const { toast } = useToast()

  const handleLogout = () => {
    logout()
    // Navegación dura (no router.push): las páginas protegidas tienen su propio
    // guard que redirige a /login en cuanto isLoggedIn pasa a false, y ese guard
    // gana la carrera contra un router.push a "/" hecho desde aquí. Un cambio de
    // página completo no puede perder esa carrera.
    window.location.href = "/"
  }

  // Vuelve a empezar el tutorial guiado (docs/221) desde la primera etapa, aunque ya se
  // hubiera terminado o saltado; los tutoriales de cada página se abren desde ahí.
  //
  // BUG CORREGIDO (pedido explícito: que al reactivar el tutorial desde acá "se cierre
  // el sidebar para que se vea lo que está haciendo"): en móvil el sidebar es un drawer
  // a pantalla completa (ver isMobileOpen), y este botón vive adentro de ese drawer —
  // al reiniciar el tour el drawer se quedaba abierto, tapando por completo el
  // resaltado del primer paso hasta que alguien lo cerraba a mano. La coordinación
  // gm:tour/gm:tour:step de arriba solo cubre el tour del Dashboard (el único que la
  // dispara); este cierre explícito aplica sin importar qué tour se esté reiniciando.
  const handleRestartTour = () => {
    setIsMobileOpen(false)
    // También vuelve a encender las pistas por acción (docs/219).
    resetHints()
    try {
      sessionStorage.removeItem(JOURNEY_PAUSED_KEY)
    } catch {
      /* sin sessionStorage */
    }
    // Pedido del dueño (docs/221): desde el Dashboard se reinicia todo el tutorial guiado;
    // desde un módulo, solo las etapas de ese módulo, y luego sigue donde iba. Una pantalla
    // sin etapas propias (p. ej. el detalle de un negocio) reabre su tutorial de página.
    const moduleChapters = chaptersForRoute(pathname ?? "")
    if (pathname === "/dashboard" || pathname === "/") {
      const restarted = restartJourney(readJourney() ?? EMPTY_JOURNEY)
      writeJourney(restarted)
      // Reiniciar quita el salto guardado en la cuenta (docs/380).
      void saveAccountSkip({ skipped: false, at: restarted.at ?? Date.now() })
      toast({ title: t("sidebar_restart_tour_toast") })
    } else if (moduleChapters.length > 0) {
      writeJourney(replayModule(readJourney() ?? EMPTY_JOURNEY, moduleChapters))
      toast({ title: t("sidebar_restart_module_toast") })
    } else {
      window.dispatchEvent(new CustomEvent("gm:tour:restart"))
      toast({ title: t("sidebar_restart_module_toast") })
    }
  }

  const toggleSidebar = () => {
    setIsCollapsed(!isCollapsed)
  }

  // Ventana única al desbloquear módulos (docs/208): qué se abrió y un botón para ir. Espera a
  // que no haya un tutorial abierto.
  const unlockItems = allNavigationItems.filter((item) => reveal.toAnnounce.includes(item.href))
  const showUnlock = unlockItems.length > 0 && !revealPreviewActive

  return (
    <>
      <ModuleUnlockDialog
        open={showUnlock}
        items={unlockItems.map((i) => ({ href: i.href, title: i.title, description: i.description, icon: i.icon }))}
        onClose={reveal.markAnnounced}
      />
      {/* Mobile Menu Button — en top-4 right-4, no left-4: el botón "Volver" de cada
          pantalla vive en top-4 left-4 dentro del contenido, y colisionaba con este
          botón fijo (ver docs/36). Ahora accede al drawer completo (Ingredientes, Órdenes
          de Compra, Ficha Técnica, Ajustes...); la navegación más usada vive en
          MobileBottomNav, abajo. */}
      {/* docs/371: en el celular, barra superior oscura con el logo y el menú (antes un botón
          flotante que tapaba el final de los títulos). El contenido baja con la clase
          `has-app-bar` (app/globals.css). */}
      <div
        className={cn(
          "fixed inset-x-0 z-50 flex h-14 items-center justify-between border-b border-sidebar-border bg-sidebar px-3 text-sidebar-foreground md:hidden",
          previewActive ? "top-10" : "top-0",
        )}
        style={{ paddingTop: "env(safe-area-inset-top)", boxSizing: "content-box" }}
      >
        <Link href="/dashboard" className="flex min-w-0 items-center gap-2">
          <GastrometricsLogo className="h-8 w-8 shrink-0 rounded-full bg-sidebar-foreground p-px" />
          <span className="truncate text-[15px] font-bold tracking-tight">
            Gastro<span className="text-sidebar-accent">metrics</span>
          </span>
        </Link>
        <Button
          variant="ghost"
          size="icon"
          className="relative h-10 w-10 text-sidebar-foreground hover:bg-sidebar-active hover:text-sidebar-foreground"
          onClick={() => setIsMobileOpen(!isMobileOpen)}
          data-journey="menu-button"
          aria-label={t("sidebar_open_menu")}
        >
          {isMobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          {!isMobileOpen && reveal.fresh.size > 0 && (
            <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-sidebar-accent ring-2 ring-sidebar animate-pulse" aria-hidden="true" />
          )}
          {/* Aviso de vencimiento del plan (docs/165): el menú del celular está cerrado casi siempre. */}
          {!isMobileOpen && <PlanCountdownDot onlyAlerts className="right-1 top-1" />}
        </Button>
      </div>

      {/* Mobile Overlay */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 bg-background/80 backdrop-blur-sm z-40 md:hidden"
          onClick={() => setIsMobileOpen(false)}
        />
      )}

      <MobileBottomNav />

      {/* Sidebar */}
      <div
        data-tour="sidebar"
        className={cn(
          "fixed left-0 z-40 bg-sidebar text-sidebar-foreground border-r border-sidebar-border transition-all duration-300 flex flex-col",
          previewActive ? "top-10 h-[calc(100%-2.5rem)]" : "top-0 h-full",
          effectiveCollapsed ? "w-16" : "w-64",
          isMobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0",
        )}
      >
        {/* Header */}
        <div className={cn("p-3 sm:p-4 border-b border-sidebar-border", effectiveCollapsed && "p-2")}>
          {effectiveCollapsed ? (
            <div className="hidden md:flex flex-col items-center gap-2">
              <GastrometricsLogo className="h-7 w-7 rounded-full bg-sidebar-foreground p-px" />
              <Button variant="ghost" size="sm" onClick={toggleSidebar} className="h-9 w-9 p-0 text-sidebar-foreground hover:bg-sidebar-active hover:text-sidebar-foreground">
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <GastrometricsLogo className="h-8 w-8 flex-shrink-0 rounded-full bg-sidebar-foreground p-px" />
                <div className="min-w-0">
                  <h2 className="font-bold tracking-[-0.02em] text-sidebar-foreground text-[15px] truncate">Gastro<span className="text-sidebar-accent">metrics</span></h2>
                  <p className="text-xs text-sidebar-muted truncate">{t("sidebar_tagline")}</p>
                </div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={toggleSidebar}
                className="h-9 w-9 p-0 flex-shrink-0 hidden md:flex text-sidebar-foreground hover:bg-sidebar-active hover:text-sidebar-foreground"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
            </div>
          )}
        </div>

        {/* User Info */}
        {!effectiveCollapsed && (
          <div className="p-3 sm:p-4 border-b border-sidebar-border">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 sm:w-10 sm:h-10 bg-sidebar-active rounded-full flex items-center justify-center flex-shrink-0">
                <span className="text-xs sm:text-sm font-semibold text-sidebar-accent">
                  {user?.name?.charAt(0)?.toUpperCase() || "U"}
                </span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-medium text-sidebar-foreground truncate text-sm">{user?.name || t("sidebar_default_user")}</p>
                <p className="text-xs text-sidebar-muted truncate">{user?.email || "usuario@email.com"}</p>
              </div>
            </div>
          </div>
        )}

        {/* Navigation */}
        {/* docs/274: degradado abajo para que un ítem cortado se lea como «hay más», no como encimado. */}
        {/* docs/363: plegado también se desplaza (antes overflow-hidden): en una pantalla baja,
            Ventas, Reportes, Negocios e Invita quedaban cortados y sin forma de llegar a ellos.
            Sin barra visible en la franja angosta; el degradado de abajo avisa que hay más. */}
        <nav className={cn("flex-1 min-h-0 p-2 pb-6 space-y-1 overflow-y-auto [mask-image:linear-gradient(to_bottom,black_calc(100%-1.5rem),transparent)]", effectiveCollapsed ? "overflow-x-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" : "")}>
          {navigationItems.map((item) => {
            // BUG CORREGIDO: "Órdenes de Compra" apunta a /menu-y-compras, que es solo un
            // shell que hace router.replace() a /business/{id}/ordenes-compra (o
            // /ordenes-compra) — una vez que el redirect aterriza, pathname ya no
            // empezaba con /menu-y-compras, así que el ítem nunca se marcaba activo
            // mientras el usuario de verdad estaba viendo esa sección.
            const isActive =
              pathname === item.href ||
              pathname.startsWith(item.href + "/") ||
              (item.href === "/menu-y-compras" && (pathname === "/ordenes-compra" || pathname.includes("/ordenes-compra")))
            const contextualHref = getContextualHref(item.href, currentBusinessId)

            // Candado visual: antes, un módulo que el plan no incluye se veía
            // idéntico a uno desbloqueado en el sidebar — el bloqueo real solo
            // aparecía DESPUÉS de navegar (FeatureLockedPage en la página de
            // destino). Pedido explícito del dueño del proyecto: que el botón se
            // vea "apagado" y explique por qué, sin tener que hacer clic primero.
            if (item.locked) {
              const minPlan = item.feature ? getMinimumPlanForFeature(item.feature) : null
              const handleLockedClick = () => {
                toast({
                  title: t("sidebar_locked_feature_toast_title"),
                  description: minPlan
                    ? t("sidebar_locked_feature_toast_desc").replace("{plan}", minPlan.name)
                    : t("sidebar_locked_feature_toast_desc_generic"),
                })
              }
              return (
                <button
                  key={item.href}
                  type="button"
                  aria-disabled="true"
                  onClick={handleLockedClick}
                  className={cn(
                    "w-full flex items-center gap-3 py-2 rounded-r-lg group relative border-l-[3px] border-transparent text-sidebar-muted/70 opacity-60 hover:opacity-90 cursor-not-allowed pl-[9px] pr-3",
                    effectiveCollapsed && "justify-center pl-2 pr-2",
                  )}
                >
                  <item.icon className="h-4 w-4 sm:h-5 sm:w-5 flex-shrink-0" />

                  {!effectiveCollapsed && (
                    <div className="flex-1 min-w-0 text-left">
                      <p className="font-medium truncate text-sm flex items-center gap-1.5">
                        {item.title}
                        <Lock className="h-3 w-3 flex-shrink-0" />
                      </p>
                      <p className="text-xs text-sidebar-muted/70 truncate hidden sm:block">
                        {minPlan
                          ? t("sidebar_locked_feature_hint").replace("{plan}", minPlan.name)
                          : t("sidebar_locked_feature_hint_generic")}
                      </p>
                    </div>
                  )}

                  {effectiveCollapsed && (
                    <>
                      <Lock className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 text-sidebar-muted" />
                      <div className="absolute left-full ml-2 px-2.5 py-1.5 bg-foreground text-background text-xs rounded-md opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap z-50">
                        {item.title} — {minPlan ? t("sidebar_locked_feature_hint").replace("{plan}", minPlan.name) : t("sidebar_locked_feature_hint_generic")}
                      </div>
                    </>
                  )}
                </button>
              )
            }

            return (
              <Link key={item.href} href={contextualHref}>
                <div
                  data-tour={`nav-${item.href}`}
                  data-module-fresh={reveal.fresh.has(item.href) ? "" : undefined}
                  className={cn(
                    "flex items-center gap-3 py-2 rounded-r-lg transition-colors duration-150 group relative border-l-[3px]",
                    reveal.fresh.has(item.href) && !isActive && "bg-sidebar-active/60",
                    isActive
                      ? "bg-sidebar-active border-sidebar-accent text-sidebar-foreground pl-[9px] pr-3"
                      : "border-transparent text-sidebar-muted hover:text-sidebar-foreground hover:bg-sidebar-active pl-[9px] pr-3",
                    effectiveCollapsed && "justify-center pl-2 pr-2",
                  )}
                  onClick={() => setIsMobileOpen(false)}
                >
                  <item.icon
                    className={cn(
                      "h-4 w-4 sm:h-5 sm:w-5 flex-shrink-0",
                      isActive ? "text-sidebar-accent" : "text-sidebar-muted group-hover:text-sidebar-foreground",
                    )}
                  />

                  {!effectiveCollapsed && (
                    <div className="flex-1 min-w-0">
                      <p className={cn("font-medium truncate text-sm flex items-center gap-1.5", isActive ? "text-sidebar-foreground font-semibold" : "")}>
                        <span className="truncate">{item.title}</span>
                        {reveal.fresh.has(item.href) && (
                          <span className="shrink-0 rounded-md bg-sidebar-accent px-1.5 py-px text-xs font-bold text-sidebar">
                            {t("sidebar_module_new")}
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-sidebar-muted truncate hidden sm:block">{item.description}</p>
                    </div>
                  )}
                  {effectiveCollapsed && reveal.fresh.has(item.href) && (
                    <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-sidebar-accent" aria-hidden="true" />
                  )}
                  {/* Resaltado de módulo recién desbloqueado (docs/208): late hasta que se visita. */}
                  {reveal.fresh.has(item.href) && !isActive && (
                    <span className="pointer-events-none absolute inset-0 rounded-r-lg ring-2 ring-sidebar-accent/60 animate-pulse" aria-hidden="true" />
                  )}

                  {/* Tooltip para modo colapsado */}
                  {effectiveCollapsed && (
                    <div className="absolute left-full ml-2 px-2.5 py-1.5 bg-foreground text-background text-xs rounded-md opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap z-50">
                      {item.title}
                    </div>
                  )}
                </div>
              </Link>
            )
          })}

          {/* Módulos que se revelan con las recetas (docs/145): explica por qué no están y
              deja verlos de todos modos. */}
          {hiddenModuleCount > 0 && !effectiveCollapsed && (
            <div className="mx-1 mt-2 rounded-lg border border-dashed border-sidebar-border px-3 py-2.5 space-y-1.5">
              <p className="text-xs text-sidebar-muted leading-snug">
                {t("sidebar_modules_hidden_hint")
                  .replace("{count}", String(hiddenModuleCount))
                  .replace("{recipes}", String(reveal.recipeCount))}
              </p>
              <button type="button" onClick={reveal.showAll} className="text-xs font-semibold text-sidebar-accent hover:underline">
                {t("sidebar_modules_show_all")}
              </button>
            </div>
          )}

          {/* Dashboard Navigation */}
          {pathname.startsWith("/business/") && !effectiveCollapsed && (
            <>
              <div className="px-3 pb-1 pt-3 text-xs font-semibold text-sidebar-muted">
                {t("sidebar_nav_section_header")}
              </div>
              <Link href="/dashboard">
                <div
                  className="flex items-center gap-3 pl-[9px] pr-3 py-2 rounded-r-lg transition-colors duration-150 group relative border-l-[3px] border-transparent text-sidebar-muted hover:text-sidebar-foreground hover:bg-sidebar-active"
                  onClick={() => setIsMobileOpen(false)}
                >
                  <GmDashboard className="h-4 w-4 flex-shrink-0 text-sidebar-muted group-hover:text-sidebar-foreground" />
                  <div className="flex-1 min-w-0">
                    <p className="font-medium truncate text-sm">{t("sidebar_dashboard_main_title")}</p>
                    <p className="text-xs text-sidebar-muted truncate hidden sm:block">{t("sidebar_dashboard_main_subtitle")}</p>
                  </div>
                </div>
              </Link>
            </>
          )}

          {/* Businesses Section - Solo mostrar en dashboard principal */}
          {businesses.length > 0 && !effectiveCollapsed && !pathname.startsWith("/business/") && (
            <>
              <div className="px-3 pb-1 pt-3 text-xs font-semibold text-sidebar-muted">
                {t("dashboard_my_businesses")}
              </div>
              <div className="space-y-1 max-h-40 overflow-y-auto">
                {businesses.map((business) => {
                  const businessPath = `/business/${business.id}`
                  const isBusinessActive = pathname.startsWith(businessPath)

                  return (
                    <Link key={business.id} href={businessPath}>
                      <div
                        className={cn(
                          "flex items-center gap-3 py-2 rounded-r-lg transition-colors duration-150 group relative border-l-[3px]",
                          isBusinessActive
                            ? "bg-sidebar-active border-sidebar-accent text-sidebar-foreground pl-[9px] pr-3"
                            : "border-transparent text-sidebar-muted hover:text-sidebar-foreground hover:bg-sidebar-active pl-[9px] pr-3",
                        )}
                        onClick={() => setIsMobileOpen(false)}
                      >
                        <GmBusinesses
                          className={cn(
                            "h-4 w-4 flex-shrink-0",
                            isBusinessActive ? "text-sidebar-accent" : "text-sidebar-muted group-hover:text-sidebar-foreground",
                          )}
                        />

                        <div className="flex-1 min-w-0">
                          <p className={cn("font-medium truncate text-sm", isBusinessActive ? "text-sidebar-foreground font-semibold" : "")}>
                            {business.name}
                          </p>
                          <p className="text-xs text-sidebar-muted truncate hidden sm:block">{t("business_header_subtitle")}</p>
                        </div>
                      </div>
                    </Link>
                  )
                })}
              </div>
            </>
          )}
        </nav>

        {/* Footer */}
        <div className={cn("p-2 border-t border-sidebar-border space-y-1", effectiveCollapsed && "p-1")}>
          {/* Reiniciar tutorial de la página actual */}
          <Button
            variant="ghost"
            size="sm"
            onClick={handleRestartTour}
            className={cn(
              "w-full justify-start gap-2 relative group text-sidebar-foreground hover:bg-sidebar-active hover:text-sidebar-foreground",
              effectiveCollapsed && "justify-center px-2",
            )}
          >
            <HelpCircle className="h-4 w-4 flex-shrink-0 text-sidebar-muted" />
            {!effectiveCollapsed && <span className="text-sm">{t("sidebar_restart_tour")}</span>}

            {/* Tooltip para modo colapsado */}
            {effectiveCollapsed && (
              <div className="absolute left-full ml-2 px-2.5 py-1.5 bg-foreground text-background text-xs rounded-md opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap z-50">
                {t("sidebar_restart_tour")}
              </div>
            )}
          </Button>

          {/* Plan actual — punto de descubrimiento hacia /mi-plan (versión dentro del
              dashboard de /planes, la pública) desde dentro de la app. BUG CORREGIDO:
              antes esto mandaba a /planes, sacando por completo al usuario del shell
              de la app para cambiar de plan y volviendo recién después. */}
          <Link href="/mi-plan" data-tour="sidebar-plan">
            <Button
              variant="ghost"
              size="sm"
              className={cn(
                "w-full justify-start gap-2 relative group h-auto min-h-9 py-1.5 text-sidebar-foreground hover:bg-sidebar-active hover:text-sidebar-foreground",
                effectiveCollapsed && "justify-center px-2",
              )}
            >
              <Sparkles className="h-4 w-4 flex-shrink-0 text-sidebar-muted" />
              {!effectiveCollapsed && (
                <span className="flex min-w-0 flex-col items-start gap-1">
                  <span className="text-sm truncate max-w-full">
                    {t("admin_accounts_plan_label")}: <span className="font-medium">{currentPlanName}</span>
                  </span>
                  {/* Cuenta regresiva del plan / pago programado (docs/165), debajo del nombre
                      para que se lea completo. Abre la ventana de vencimiento. */}
                  <PlanCountdownChip />
                </span>
              )}
              {effectiveCollapsed && <PlanCountdownDot className="top-1 right-2" />}
              {effectiveCollapsed && (
                <div className="absolute left-full ml-2 px-2.5 py-1.5 bg-foreground text-background text-xs rounded-md opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap z-50">
                  {t("sidebar_plan_line").replace("{plan}", currentPlanName)}
                </div>
              )}
            </Button>
          </Link>

          {/* Settings with Theme Selector */}
          <SettingsDialog
            trigger={
              <Button
                variant="ghost"
                size="sm"
                className={cn(
                  "w-full justify-start gap-2 relative group text-sidebar-foreground hover:bg-sidebar-active hover:text-sidebar-foreground",
                  effectiveCollapsed && "justify-center px-2",
                )}
              >
                <Settings className="h-4 w-4 flex-shrink-0 text-sidebar-muted" />
                {!effectiveCollapsed && <span className="text-sm">{t("nav_ajustes")}</span>}

                {/* Tooltip para modo colapsado */}
                {effectiveCollapsed && (
                  <div className="absolute left-full ml-2 px-2.5 py-1.5 bg-foreground text-background text-xs rounded-md opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap z-50">
                    {t("nav_ajustes")}
                  </div>
                )}
              </Button>
            }
          />

          {/* Logout */}
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className={cn(
                  "w-full justify-start gap-2 text-sidebar-foreground hover:bg-sidebar-active hover:text-sidebar-foreground relative group",
                  effectiveCollapsed && "justify-center px-2",
                )}
              >
                <LogOut className="h-4 w-4 flex-shrink-0 text-sidebar-muted" />
                {!effectiveCollapsed && <span className="text-sm">{t("nav_cerrar_sesion")}</span>}

                {/* Tooltip para modo colapsado */}
                {effectiveCollapsed && (
                  <div className="absolute left-full ml-2 px-2.5 py-1.5 bg-foreground text-background text-xs rounded-md opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap z-50">
                    {t("nav_cerrar_sesion")}
                  </div>
                )}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t("sidebar_logout_confirm_title")}</AlertDialogTitle>
                <AlertDialogDescription>{t("sidebar_logout_confirm_description")}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t("common_cancel")}</AlertDialogCancel>
                <AlertDialogAction onClick={handleLogout}>{t("nav_cerrar_sesion")}</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>

      {/* Main content spacer */}
      <div className={cn("hidden md:block transition-all duration-300", isCollapsed ? "w-16" : "w-64")} />
    </>
  )
}
