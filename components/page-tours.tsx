"use client"

import { useEffect, useRef, useState } from "react"

import { useRouter } from "next/navigation"
import { PageTour, type TourStep } from "@/components/page-tour"
import { useLanguage } from "@/contexts/language-context"
import { useActiveMembership, useFeatureAccess, usePart } from "@/lib/plan-access"
import { SCANNER_RELEASE_READY } from "@/lib/scanner-publication"
import { scannerReleaseCopy, type ScannerGuideContext } from "@/lib/i18n/scanner-release-copy"
import type { LanguageCode } from "@/lib/i18n/translations"

// Guide steps reference a visible entry point (not a dialog that has not been opened).
// They never grant access or open the scanner/camera automatically.
function scannerStep(language:LanguageCode, context:ScannerGuideContext, selector:string, permitted:boolean):TourStep[] {
  if(!SCANNER_RELEASE_READY||!permitted)return []
  const guide=scannerReleaseCopy(language).contexts[context]
  return [{id:"scanner-"+context,title:guide.title,description:guide.description,selector}]
}

// Tours ligeros por página — cada uno corre una sola vez (su propio storageKey en
// localStorage), la primera vez que el usuario visita esa sección. Todos comparten
// el motor de components/page-tour.tsx; ver ese archivo para la lógica de spotlight.
// El texto de cada paso viene de lib/i18n/translations.ts (claves tour_*) para que
// el tutorial cambie de idioma junto con el resto de la app.

export function FichaTecnicaTour({ hasIngredients }: { hasIngredients: boolean }) {
  const { t } = useLanguage()
  const steps: TourStep[] = [
    {
      id: "header",
      title: t("tour_ficha_header_title"),
      description: t("tour_ficha_header_desc"),
      selector: '[data-tour="ficha-header"]',
    },
    // Flujo coherente (docs/273): solo se invita a ir a Ingredientes si todavía no hay
    // ninguno; con ingredientes ya cargados, el recorrido va directo a armar la receta.
    ...(hasIngredients
      ? []
      : [
          {
            id: "warning",
            title: t("tour_ficha_warning_title"),
            description: t("tour_ficha_warning_desc"),
            selector: '[data-tour="ficha-warning"]',
          } as TourStep,
          {
            id: "ingredientes-btn",
            title: t("tour_ficha_ingredientes_btn_title"),
            description: t("tour_ficha_ingredientes_btn_desc"),
            selector: '[data-tour="ficha-ingredientes-btn"]',
          } as TourStep,
        ]),
    {
      id: "kind",
      title: t("tour_ficha_kind_title"),
      description: t("tour_ficha_kind_desc"),
      selector: '[data-tour="ficha-kind"]',
    },
    {
      id: "name-classification",
      title: t("tour_ficha_name_title"),
      description: t("tour_ficha_name_desc"),
      selector: '[data-tour="ficha-name-classification"]',
    },
    {
      id: "paso-rendimiento",
      title: t("tour_ficha_paso_title"),
      description: t("tour_ficha_paso_desc"),
      selector: '[data-tour="ficha-paso-rendimiento"]',
    },
    {
      id: "pax",
      title: t("tour_ficha_pax_title"),
      description: t("tour_ficha_pax_desc"),
      selector: '[data-tour="ficha-pax"]',
    },
    {
      id: "ingredients-table",
      title: t("tour_ficha_ingredients_table_title"),
      description: t("tour_ficha_ingredients_table_desc"),
      selector: '[data-tour="ficha-ingredients-table"]',
    },
    // Alérgenos y tipo de plato (docs/324); después del procedimiento y antes del precio (docs/351).
    { id: "dish-labels", title: t("tour_ficha_dish_labels_title"), description: t("tour_ficha_dish_labels_desc"), selector: '[data-tour="ficha-dish-labels"]' },
    {
      id: "pricing",
      title: t("tour_ficha_pricing_title"),
      description: t("tour_ficha_pricing_desc"),
      selector: '[data-tour="ficha-pricing"]',
    },
    { id: "price-tax", title: t("tour_ficha_price_tax_title"), description: t("tour_ficha_price_tax_desc"), selector: '[data-tour="ficha-price-tax"]' },
    {
      id: "summary",
      title: t("tour_ficha_summary_title"),
      description: t("tour_ficha_summary_desc"),
      selector: '[data-tour="ficha-summary"]',
    },
    {
      id: "save",
      title: t("tour_ficha_save_title"),
      description: t("tour_ficha_save_desc"),
      selector: '[data-tour="ficha-save"]',
    },
    {
      // Chat de soporte (docs/204): botón de ayuda en la esquina, en todas las pantallas.
      id: "support-chat",
      title: t("tour_support_chat_title"),
      description: t("tour_support_chat_desc"),
      selector: '[data-tour="support-chat"]',
    },
  ]

  return <PageTour steps={steps} storageKey="tour_completed_ficha-tecnica" />
}

// docs/273: con ingredientes ya cargados, terminar no abre la importación; con recetas ya
// hechas, cerrar no empuja a la Ficha Técnica (esa persona ya pasó por ahí).
export function IngredientesTour({
  onOpenImport,
  hasIngredients = false,
  hasRecipes = false,
}: { onOpenImport?: () => void; hasIngredients?: boolean; hasRecipes?: boolean } = {}) {
  const { t,language } = useLanguage()
  const scannerIngredients = useFeatureAccess("ingredients")===true
  const router = useRouter()
  // Terminar el recorrido abre la importación masiva (docs/145); saltarlo sigue llevando
  // a Ficha Técnica como antes. page-tour.tsx llama a onClose ANTES que a onFinish, así
  // que onClose espera un instante para saber si fue un "terminar".
  const finishedRef = useRef(false)
  const steps: TourStep[] = [
    {
      id: "header",
      title: t("tour_ing_header_title"),
      description: t("tour_ing_header_desc"),
      selector: '[data-tour="ing-header"]',
    },
    // Importar va antes que "Nuevo": traer la lista que ya tienes es lo más rápido (docs/148).
    { id: "import", title: t("tour_ing_import_title"), description: t("tour_ing_import_desc"), selector: '[data-tour="ing-import"]' },
    { id: "new", title: t("tour_ing_new_title"), description: t("tour_ing_new_desc"), selector: '[data-tour="ing-new"]' },
    ...scannerStep(language,"ingredientes",'[data-testid="scanner-open-catalog"]',scannerIngredients),
    // Empaques y desechables también son costo del plato — pedido del dueño del proyecto
    // (2026-09-29): que el usuario lo tenga en cuenta desde el primer ingrediente.
    {
      id: "packaging",
      title: t("tour_ing_packaging_title"),
      description: t("tour_ing_packaging_desc"),
      selector: '[data-tour="ing-new"]',
    },
    // docs/299: una salsa, masa o fondo propio no se agrega aquí: va en Ficha Técnica como Subreceta.
    { id: "subrecipe", title: t("tour_ing_subrecipe_title"), description: t("tour_ing_subrecipe_desc"), selector: '[data-tour="ing-new"]' },
    { id: "search", title: t("tour_ing_search_title"), description: t("tour_ing_search_desc"), selector: '[data-tour="ing-search"]' },
    { id: "unit-switch", title: t("tour_ing_unit_switch_title"), description: t("tour_ing_unit_switch_desc"), selector: '[data-tour="ing-unit-switch"]' },
    { id: "table", title: t("tour_ing_table_title"), description: t("tour_ing_table_desc"), selector: '[data-tour="ing-table"]' },
    // docs/219: tocar un ingrediente abre su panel (editar, merma, eliminar).
    { id: "row", title: t("tour_ing_row_title"), description: t("tour_ing_row_desc"), selector: "[data-ingredient-row]" },
    // docs/345: elegir varios para migrarlos a otro negocio o borrarlos de una vez.
    { id: "select", title: t("tour_ing_select_title"), description: t("tour_ing_select_desc"), selector: '[data-tour="ing-more-actions"]' },
    // Merma (docs/272, docs/279): por categoría en todos los planes; antes el recorrido de la
    // página no la mencionaba y solo la enseñaba el tutorial guiado.
    { id: "merma", title: t("tour_ing_merma_title"), description: t("tour_ing_merma_desc"), selector: '[data-tour="ingredientes-merma-button"]' },
    // Alérgenos sugeridos (docs/324): en el formulario y la revisión de todos a la vez.
    { id: "allergens", title: t("tour_ing_allergens_title"), description: t("tour_ing_allergens_desc"), selector: '[data-tour="ing-allergen-review"]' },
    // Último paso (docs/145): carga masiva primero, sin esconder la opción manual.
    { id: "bulk", title: t("tour_ing_bulk_title"), description: t("tour_ing_bulk_desc"), selector: '[data-tour="ing-import"]' },
  ]

  // Cierra el recorrido guiado que empieza en el Dashboard (OnboardingTour) → termina
  // acá en Ingredientes: al cerrar ESTE tour, ya sea terminándolo o saltándolo, lleva
  // directo a Ficha Técnica en vez de solo cerrarse — mismo patrón que OnboardingTour
  // usa para llegar hasta acá. Pedido explícito del dueño del proyecto: "forzar al
  // usuario de llevarlo de la mano al ingredientes y luego a ficha técnica" — por eso
  // el redirect vive en onClose (se dispara siempre, saltando o terminando el tour),
  // no en onFinish (que page-tour.tsx solo dispara al terminar el último paso).
  return (
    <PageTour
      steps={steps}
      storageKey="tour_completed_ingredientes"
      finishLabel={onOpenImport && !hasIngredients ? t("tour_finish_open_import") : hasRecipes ? undefined : t("tour_finish_go_ficha")}
      onFinish={() => {
        finishedRef.current = true
        if (!hasIngredients) onOpenImport?.()
      }}
      onClose={() =>
        setTimeout(() => {
          if (hasRecipes) return
          if (!finishedRef.current || !onOpenImport || hasIngredients) router.push("/ficha-tecnica")
        }, 0)
      }
    />
  )
}

export function InventarioTour() {
  const { t,language } = useLanguage()
  const scanInventory=useFeatureAccess("inventory")===true
  const steps: TourStep[] = [
    {
      id: "header",
      title: t("tour_inv_header_title"),
      description: t("tour_inv_header_desc"),
      selector: '[data-tour="inv-header"]',
    },
    // Rediseño de docs/423: «Contar existencias» es la acción principal; agregar, pérdida,
    // recibir compra, importar conteo y PDF viven en «Acciones».
    { id: "register", title: t("tour_inv_register_title"), description: t("tour_inv_register_desc"), selector: '[data-tour="inv-register"]' },
    ...scannerStep(language,"inventario",'[data-tour="inv-register"]',scanInventory),
    { id: "add", title: t("tour_inv_add_title"), description: t("tour_inv_add_desc"), selector: '[data-tour="inv-actions"]' },
    // docs/219: tocar un producto abre su panel (editar, registrar conteo, historial).
    { id: "row", title: t("tour_inv_row_title"), description: t("tour_inv_row_desc"), selector: "[data-inventory-row]" },
    // Pérdidas fuera de las ventas y su control en dinero (docs/283).
    { id: "loss", title: t("tour_inv_loss_title"), description: t("tour_inv_loss_desc"), selector: "[data-inventory-row]" },
    { id: "control", title: t("tour_inv_control_title"), description: t("tour_inv_control_desc"), selector: '[data-tour="inv-control-tab"]' },
    // Estaciones (docs/424): sin estaciones la pestaña no existe y el paso sale al centro.
    { id: "stations", title: t("tour_inv_stations_title"), description: t("tour_inv_stations_desc"), selector: '[data-tour="inv-stations-tab"]' },

  ]

  return <PageTour steps={steps} storageKey="tour_completed_inventario" />
}

// docs/273: si ya hay recetas, terminar no abre «Importar receta».
export function MisRecetasTour({ onOpenImport, hasRecipes = false }: { onOpenImport?: () => void; hasRecipes?: boolean } = {}) {
  const { t } = useLanguage()
  const steps: TourStep[] = [
    {
      id: "header",
      title: t("tour_recetas_header_title"),
      description: t("tour_recetas_header_desc"),
      selector: '[data-tour="recetas-header"]',
    },
    // docs/148: importar las recetas que ya tienes (texto, archivo o foto) es el camino
    // más rápido; el recorrido termina abriendo esa ventana.
    { id: "import", title: t("tour_recetas_import_title"), description: t("tour_recetas_import_desc"), selector: '[data-tour="recetas-import"]' },
    { id: "new", title: t("tour_recetas_new_title"), description: t("tour_recetas_new_desc"), selector: '[data-tour="recetas-new"]' },
    { id: "trash", title: t("tour_recetas_trash_title"), description: t("tour_recetas_trash_desc"), selector: '[data-tour="recetas-trash"]' },
    // docs/345: elegir varias para migrarlas o mandarlas a la papelera de una vez.
    { id: "select", title: t("tour_recetas_select_title"), description: t("tour_recetas_select_desc"), selector: '[data-tour="recetas-select"]' },
    { id: "stats", title: t("tour_recetas_stats_title"), description: t("tour_recetas_stats_desc"), selector: '[data-tour="recetas-stats"]' },
    // Íconos y filtro por alérgenos y tipo de plato (docs/324).
    { id: "diet-filter", title: t("tour_recetas_diet_title"), description: t("tour_recetas_diet_desc"), selector: '[data-tour="recetas-diet-filter"]' },
    // docs/219: tocar una receta abre su panel (ver, editar, PDF, duplicar, eliminar).
    { id: "card", title: t("tour_recetas_card_title"), description: t("tour_recetas_card_desc"), selector: "[data-recipe-card]" },
  ]

  return (
    <PageTour
      steps={steps}
      storageKey="tour_completed_mis-recetas"
      finishLabel={onOpenImport && !hasRecipes ? t("tour_finish_open_recipe_import") : undefined}
      onFinish={hasRecipes ? undefined : onOpenImport}
    />
  )
}

export function MenusTour() {
  const { t } = useLanguage()
  const steps: TourStep[] = [
    {
      id: "header",
      title: t("tour_menus_header_title"),
      description: t("tour_menus_header_desc"),
      selector: '[data-tour="menus-header"]',
    },
    {
      id: "new",
      title: t("tour_menus_new_title"),
      description: t("tour_menus_new_desc"),
      selector: '[data-tour="menus-new"]',
    },
    {
      id: "mep",
      title: t("tour_menus_mep_title"),
      description: t("tour_menus_mep_desc"),
      selector: '[data-tour="menus-mep"]',
    },
    {
      // docs/219: ya no hay menú de tres puntos — tocar un menú abre su panel con todas
      // las acciones (ver, editar, duplicar, exportación PDF unificada, MEP y compras).
      id: "card",
      title: t("tour_menus_card_title"),
      description: t("tour_menus_card_desc"),
      selector: "[data-menu-card]",
    },
    { id: "service-card", title: t("service_card_title"), description: t("service_card_tour_menus"), selector: "[data-menu-card]" },
  ]

  return <PageTour steps={steps} storageKey="tour_completed_menus" />
}

// MEP — mise en place de un menú (docs/202).
export function MepTour() {
  const { t } = useLanguage()
  const steps: TourStep[] = [
    { id: "header", title: t("tour_mep_header_title"), description: t("tour_mep_header_desc"), selector: '[data-tour="mep-header"]' },
    { id: "menu", title: t("tour_mep_menu_title"), description: t("tour_mep_menu_desc"), selector: '[data-tour="mep-menu"]' },
    { id: "days", title: t("tour_mep_days_title"), description: t("tour_mep_days_desc"), selector: '[data-tour="mep-days"]' },
    { id: "areas", title: t("tour_mep_areas_title"), description: t("tour_mep_areas_desc"), selector: '[data-tour="mep-areas"]' },
    { id: "dishes", title: t("tour_mep_dishes_title"), description: t("tour_mep_dishes_desc"), selector: '[data-tour="mep-dishes"]' },
    { id: "preps", title: t("tour_mep_preps_title"), description: t("tour_mep_preps_desc"), selector: '[data-tour="mep-preps"]' },
    { id: "progress", title: t("tour_mep_progress_title"), description: t("tour_mep_progress_desc"), selector: '[data-tour="mep-progress"]' },
    { id: "share", title: t("tour_mep_share_title"), description: t("tour_mep_share_desc"), selector: '[data-tour="mep-share"]' },
  ]
  return <PageTour steps={steps} storageKey="tour_completed_mep" />
}

// canAccessFinance viene de useFeatureAccess("stats_finance") en app/estadisticas/page.tsx —
// sin esto, el tour mencionaba y apuntaba a la pestaña Finanzas (import de POS) para
// CUALQUIER plan, incluido Chef de Partie, que no la tiene todavía: el paso caía a un
// recuadro centrado sin nada que resaltar (page-tour.tsx ya tolera un selector que no
// existe), pero seguía describiendo una función bloqueada.
//
// El paso de la pestaña "Ventas" (registro manual dentro de Estadísticas) se quitó de
// este tour cuando ese registro se separó a su propio módulo (/ventas, ver docs/124) —
// la pestaña que este paso resaltaba ya no existe en esta página.
export function EstadisticasTour({
  canAccessFinance,
  canAccessPlan = canAccessFinance,
  isBusiness = false,
}: {
  canAccessFinance: boolean
  /** Planear y Personal: desde Chef de Partie (docs/332). */
  canAccessPlan?: boolean
  /** Personal solo existe dentro de un negocio (docs/322). */
  isBusiness?: boolean
}) {
  const { t } = useLanguage()
  // Igual que en Configuración (ver docs/35): las pestañas son Radix Tabs, así que el
  // contenido de la pestaña inactiva no existe en el DOM hasta que se hace clic — y
  // TabsTrigger reacciona a onMouseDown, no a onClick.
  const clickTab = (id: string) => () => {
    document.getElementById(id)?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }))
  }

  const steps: TourStep[] = [
    {
      id: "header",
      title: t("tour_stats_header_title"),
      description: t("tour_stats_header_desc"),
      selector: '[data-tour="stats-header"]',
    },
    {
      id: "export-reports",
      title: t("report_export_title"),
      description: t("report_export_description"),
      selector: '[data-tour="stats-export"]',
    },
    {
      id: "overview-cards",
      title: t("tour_stats_overview_title"),
      description: t("tour_stats_overview_desc"),
      selector: '[data-tour="stats-overview-cards"]',
      beforeShow: clickTab("stats-tab-panorama"),
    },
    // docs/428: estaciones de trabajo en Reportes (si el inventario está organizado por estaciones).
    {
      id: "stations",
      title: t("tour_stats_stations_title"),
      description: t("tour_stats_stations_desc"),
      selector: '[data-testid="stats-stations"]',
    },
    {
      id: "suppliers",
      title: t("tour_stats_suppliers_title"),
      description: t("tour_stats_suppliers_desc"),
      selector: '[data-tour="stats-suppliers"]',
      beforeShow: clickTab("stats-tab-proveedores"),
    },
    {
      id: "price-history",
      title: t("tour_stats_price_history_title"),
      description: t("tour_stats_price_history_desc"),
      selector: '[data-tour="stats-price-history"]',
    },
    {
      id: "merma",
      title: t("tour_stats_merma_title"),
      description: t("tour_stats_merma_desc"),
      selector: '[data-tour="stats-merma"]',
      beforeShow: clickTab("stats-tab-merma"),
    },
    ...(canAccessFinance
      ? [
          {
            id: "finanzas-import",
            title: t("tour_stats_finanzas_import_title"),
            description: t("tour_stats_finanzas_import_desc"),
            selector: '[data-tour="finanzas-import-pos"]',
            beforeShow: clickTab("stats-tab-finanzas"),
          } as TourStep,
          {
            id: "finanzas-key-cards",
            title: t("tour_stats_finanzas_cards_title"),
            description: t("tour_stats_finanzas_cards_desc"),
            selector: '[data-tour="finanzas-key-cards"]',
          } as TourStep,
          // docs/428: «Tus negocios», solo en el Dashboard personal.
          ...(isBusiness
            ? []
            : [
                {
                  id: "your-businesses",
                  title: t("tour_stats_your_businesses_title"),
                  description: t("tour_stats_your_businesses_desc"),
                  selector: '[data-testid="your-businesses-report"]',
                } as TourStep,
              ]),
          {
            id: "finanzas-sales-detail",
            title: t("tour_stats_finanzas_sales_title"),
            description: t("tour_stats_finanzas_sales_desc"),
            selector: '[data-tour="ventas-tables-card"]',
          } as TourStep,
          // docs/325: ventas por tipo de plato (res, cerdo, vegetariano…).
          {
            id: "finanzas-dish-types",
            title: t("tour_fin_dish_types_title"),
            description: t("tour_fin_dish_types_desc"),
            selector: '[data-tour="finanzas-dish-types"]',
          } as TourStep,
        ]
      : []),
    // Planear y Personal desde Chef de Partie (docs/332).
    ...(canAccessPlan
      ? [
          // docs/322: Planear (pronóstico y presupuesto) y Personal (solo en un negocio).
            {
              id: "plan",
              title: t("tour_stats_plan_title"),
              description: t("tour_stats_plan_desc"),
              selector: '[data-tour="stats-plan"]',
              beforeShow: clickTab("stats-tab-planear"),
            } as TourStep,
            ...(isBusiness
              ? [
                  {
                    id: "personal",
                    title: t("tour_stats_personal_title"),
                    description: t("tour_stats_personal_desc"),
                    selector: '[data-tour="stats-personal"]',
                    beforeShow: clickTab("stats-tab-personal"),
                  } as TourStep,
                ]
              : []),
        ]
      : []),
  ]

  return <PageTour steps={steps} storageKey="tour_completed_estadisticas" />
}

// Ventas (docs/215): registro por cuentas y mesas, detalle por mesas e historial.
export function VentasTour() {
  const { t,language } = useLanguage()
  const scanSales=useFeatureAccess("manual_sales")===true
  const scanPos=useFeatureAccess("pos")===true
  const steps: TourStep[] = [
    { id: "header", title: t("tour_ventas_header_title"), description: t("tour_ventas_header_desc"), selector: '[data-tour="ventas-header"]' },
    { id: "register", title: t("tour_ventas_register_title"), description: t("tour_ventas_register_desc"), selector: '[data-tour="ventas-register-button"]' },
    ...scannerStep(language,"ventas",'[data-tour="ventas-register-button"]',scanSales&&scanPos),
    { id: "tickets", title: t("tour_ventas_tickets_title"), description: t("tour_ventas_tickets_desc"), selector: '[data-tour="ventas-register-card"]' },
    // docs/219: tocar un registro abre su panel (desglose, cuadre, editar, eliminar).
    { id: "entry", title: t("tour_ventas_entry_title"), description: t("tour_ventas_entry_desc"), selector: "[data-sales-row]" },
    // Cuadre de caja (docs/217).
    { id: "cashup", title: t("tour_ventas_cashup_title"), description: t("tour_ventas_cashup_desc"), selector: '[data-tour="ventas-cashup"]' },
    { id: "tables", title: t("tour_ventas_tables_title"), description: t("tour_ventas_tables_desc"), selector: '[data-tour="ventas-tables-card"]' },
    { id: "history", title: t("tour_ventas_history_title"), description: t("tour_ventas_history_desc"), selector: '[data-tour="ventas-history"]' },
    // Impuesto por línea y perfil fiscal (docs/435).
    // Productos sin receta (docs/438).
    { id: "products", title: t("tour_ventas_products_title"), description: t("tour_ventas_products_desc"), selector: "#ventas-tab-productos" },
    { id: "taxes", title: t("tour_ventas_taxes_title"), description: t("tour_ventas_taxes_desc"), selector: '[data-tour="ventas-header"]' },
  ]
  return <PageTour steps={steps} storageKey="tour_completed_ventas" />
}

// Salón (docs/268): POS propio — plano, pedido por silla, cocina y ajustes.
export function SalonTour({ canEdit = true }: { canEdit?: boolean } = {}) {
  const { t,language } = useLanguage()
  const scanPos=useFeatureAccess("pos")===true
  const scanOrders=usePart("pos.orders")===true
  // Radix Tabs: la pestaña inactiva no existe en el DOM y el trigger reacciona a mousedown.
  const clickTab = (id: string) => () => {
    document.getElementById(id)?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }))
  }
  const steps: TourStep[] = [
    { id: "header", title: t("tour_salon_header_title"), description: t("tour_salon_header_desc"), selector: '[data-tour="salon-header"]' },
    { id: "service-card", title: t("service_card_title"), description: t("service_card_tour_salon"), selector: '[data-tour="salon-service-card"]' },
    { id: "summary", title: t("tour_salon_summary_title"), description: t("tour_salon_summary_desc"), selector: '[data-tour="salon-summary"]', beforeShow: clickTab("salon-tab-salon") },
    // Mesas en tarjetas o plano, y lo pensado para el mesero (docs/302).
    { id: "view", title: t("tour_salon_view_title"), description: t("tour_salon_view_desc"), selector: '[data-tour="salon-view"]', beforeShow: clickTab("salon-tab-salon") },
    { id: "map", title: t("tour_salon_map_title"), description: t("tour_salon_map_desc"), selector: '[data-tour="salon-map"]', beforeShow: clickTab("salon-tab-salon") },
    { id: "waiter", title: t("tour_salon_waiter_title"), description: t("tour_salon_waiter_desc"), selector: '[data-tour="salon-map"]' },
    { id: "quick", title: t("tour_salon_quick_title"), description: t("tour_salon_quick_desc"), selector: '[data-tour="salon-map"]' },
    { id: "takeaway", title: t("tour_salon_takeaway_title"), description: t("tour_salon_takeaway_desc"), selector: '[data-tour="salon-takeaway"]' },
    ...scannerStep(language,"salon",'[data-tour="salon-header"]',scanPos&&scanOrders),
    // Encargos (docs/445).
    { id: "bookings", title: t("tour_salon_bookings_title"), description: t("tour_salon_bookings_desc"), selector: '[data-tour="salon-bookings"]', beforeShow: clickTab("salon-tab-encargos") },
    { id: "kitchen", title: t("tour_salon_kitchen_title"), description: t("tour_salon_kitchen_desc"), selector: '[data-tour="salon-kitchen-tab"]', beforeShow: clickTab("salon-tab-cocina") },
    { id: "safe", title: t("tour_salon_safe_title"), description: t("tour_salon_safe_desc"), selector: '[data-tour="salon-header"]', beforeShow: clickTab("salon-tab-salon") },
    ...(canEdit
      ? [
          { id: "floor", title: t("tour_salon_floor_title"), description: t("tour_salon_floor_desc"), selector: '[data-tour="salon-settings"]', beforeShow: clickTab("salon-tab-ajustes") } as TourStep,
          { id: "floor-base", title: t("tour_salon_floorbase_title"), description: t("tour_salon_floorbase_desc"), selector: '[data-tour="salon-floor-base"]' } as TourStep,
          { id: "extras", title: t("tour_salon_extras_title"), description: t("tour_salon_extras_desc"), selector: '[data-tour="salon-extras"]' } as TourStep,
          // Horario del personal (docs/323).
          { id: "schedule", title: t("tour_salon_schedule_title"), description: t("tour_salon_schedule_desc"), selector: '[data-tour="salon-schedule"]', beforeShow: clickTab("salon-tab-horario") } as TourStep,
        ]
      : []),
  ]
  return <PageTour steps={steps} storageKey="tour_completed_salon" />
}

export function OrdenesCompraTour() {
  const { t,language } = useLanguage()
  const scanPurchase=useFeatureAccess("purchase_orders_manual")===true
  const scanFinance=useFeatureAccess("stats_finance")===true
  const steps: TourStep[] = [
    {
      id: "header",
      title: t("tour_ordenes_header_title"),
      description: t("tour_ordenes_header_desc"),
      selector: '[data-tour="ordenes-header"]',
    },
    { id: "new", title: t("tour_ordenes_new_title"), description: t("tour_ordenes_new_desc"), selector: '[data-tour="ordenes-new"]' },
    { id: "auto-suggest", title: t("tour_ordenes_auto_suggest_title"), description: t("tour_ordenes_auto_suggest_desc"), selector: '[data-tour="ordenes-auto-suggest"]' },
    { id: "search", title: t("tour_ordenes_search_title"), description: t("tour_ordenes_search_desc"), selector: '[data-tour="ordenes-search"]' },
    // docs/219: editar, PDF, enviar, duplicar y eliminar viven en el panel de cada orden.
    { id: "row", title: t("tour_ordenes_row_title"), description: t("tour_ordenes_row_desc"), selector: "[data-order-row]" },
    // docs/322: recibir revisando lo que llegó y devolver al proveedor.
    { id: "receive", title: t("tour_ordenes_receive_title"), description: t("tour_ordenes_receive_desc"), selector: "[data-order-row]" },
    ...scannerStep(language,"compras",'[data-tour="ordenes-header"]',scanPurchase),
    ...scannerStep(language,"ocr",'[data-tour="ordenes-header"]',scanPurchase&&scanFinance),
  ]

  return <PageTour steps={steps} storageKey="tour_completed_ordenes-compra" />
}

// Tour del diálogo de Configuración — a diferencia de los demás tours (montados una
// sola vez por página), este vive DENTRO del contenido del Dialog (ver
// components/settings-dialog.tsx), así que se monta de nuevo cada vez que el diálogo
// se abre — su propia bandera de localStorage (storageKey) se encarga de que solo se
// muestre una vez en la vida del usuario, igual que los demás. Cada paso que apunta a
// una pestaña que no es "Perfil" (la que abre por defecto) usa `beforeShow` para
// hacer clic en su trigger antes de buscar el elemento — si no, el contenido de esa
// pestaña ni siquiera existe en el DOM todavía (Radix Tabs no monta pestañas inactivas).
// showDeveloperTools viene de !isTeamPreview en components/settings-dialog.tsx — sin
// esto, el tour intentaba abrir y explicar la pestaña "Cuenta" (eliminar cuenta)
// incluso para un invitado de equipo, para quien esa pestaña ya no existe en el DOM
// (docs/88) — el paso caía a un recuadro centrado sin nada que resaltar, pero seguía
// describiendo una función a la que no tiene acceso.
export function SettingsTour({ showDeveloperTools = true }: { showDeveloperTools?: boolean } = {}) {
  const { t } = useLanguage()
  // Radix's TabsTrigger cambia de pestaña en su handler de onMouseDown (o onFocus en
  // modo de activación automática) — nunca en onClick. `element.click()` no dispara
  // ninguno de los dos, así que no cambia de pestaña aquí; se simula un mousedown real.
  const clickTab = (id: string) => () => {
    document.getElementById(id)?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }))
  }

  const steps: TourStep[] = [
    {
      id: "tabs",
      title: t("tour_settings_tabs_title"),
      description: t("tour_settings_tabs_desc"),
      selector: '[data-tour="settings-tabs"]',
    },
    {
      id: "profile",
      title: t("tour_settings_profile_title"),
      description: t("tour_settings_profile_desc"),
      selector: '[data-tour="settings-profile-fields"]',
      beforeShow: clickTab("settings-tab-profile"),
    },
    {
      id: "appearance",
      title: t("tour_settings_appearance_title"),
      description: t("tour_settings_appearance_desc"),
      selector: '[data-tour="settings-appearance-theme"]',
      beforeShow: clickTab("settings-tab-appearance"),
    },
    {
      id: "regional",
      title: t("tour_settings_regional_title"),
      description: t("tour_settings_regional_desc"),
      selector: '[data-tour="settings-regional-fields"]',
      beforeShow: clickTab("settings-tab-regional"),
    },
    {
      id: "taxes",
      title: t("tour_settings_taxes_title"),
      description: t("tour_settings_taxes_desc"),
      selector: '[data-tour="settings-taxes"]',
      beforeShow: clickTab("settings-tab-regional"),
    },
    {
      id: "channels",
      title: t("tour_settings_channels_title"),
      description: t("tour_settings_channels_desc"),
      selector: '[data-tour="settings-channels"]',
      beforeShow: clickTab("settings-tab-regional"),
    },
    {
      id: "notifications",
      title: t("tour_settings_notifications_title"),
      description: t("tour_settings_notifications_desc"),
      selector: '[data-tour="settings-notifications-toggles"]',
      beforeShow: clickTab("settings-tab-notifications"),
    },
    ...(showDeveloperTools
      ? [
          {
            id: "account-delete",
            title: t("tour_settings_account_delete_title"),
            description: t("tour_settings_account_delete_desc"),
            selector: '[data-tour="settings-account-delete"]',
            beforeShow: clickTab("settings-tab-account"),
          } as TourStep,
        ]
      : []),
    {
      id: "save",
      title: t("tour_settings_save_title"),
      description: t("tour_settings_save_desc"),
      selector: '[data-tour="settings-save"]',
    },
  ]

  return <PageTour steps={steps} storageKey="tour_completed_settings-dialog" ignoreJourney />
}

export function EquipoTour({ hasMembers }: { hasMembers: boolean }) {
  const { t } = useLanguage()
  const steps: TourStep[] = [
    {
      id: "header",
      title: t("tour_equipo_header_title"),
      description: t("tour_equipo_header_desc"),
      selector: '[data-tour="equipo-header"]',
    },
    {
      id: "invite",
      title: t("tour_equipo_invite_title"),
      description: t("tour_equipo_invite_desc"),
      selector: '[data-tour="equipo-invite"]',
    },
    // Permisos por módulo y nivel de PDF (docs/216).
    {
      id: "permissions",
      title: t("tour_equipo_permissions_title"),
      description: t("tour_equipo_permissions_desc"),
      selector: '[data-tour="equipo-invite"]',
    },
    // Plantillas, partes de cada módulo y PDF por tipo (docs/303).
    { id: "parts", title: t("tour_equipo_parts_title"), description: t("tour_equipo_parts_desc"), selector: '[data-tour="equipo-invite"]' },
    // Quién ve costos (docs/304).
    { id: "info", title: t("tour_equipo_info_title"), description: t("tour_equipo_info_desc"), selector: '[data-tour="equipo-invite"]' },
    ...(hasMembers
      ? [
          {
            id: "members",
            title: t("tour_equipo_members_title"),
            description: t("tour_equipo_members_desc"),
            selector: '[data-tour="equipo-members"]',
          } as TourStep,
        ]
      : []),
  ]

  return <PageTour steps={steps} storageKey="tour_completed_equipo" />
}

export function MiPlanTour({ hasManageButton }: { hasManageButton: boolean }) {
  const { t } = useLanguage()
  // Desde la invitación de las 3 horas (docs/337): solo los pasos de «Regala un mes, gana un mes».
  const [onlyInvite] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("desde") === "invita")
  useEffect(() => {
    if (!onlyInvite) return
    const url = new URL(window.location.href)
    url.searchParams.delete("desde")
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`)
  }, [onlyInvite])
  const allSteps: TourStep[] = [
    {
      id: "header",
      title: t("tour_miplan_header_title"),
      description: t("tour_miplan_header_desc"),
      selector: '[data-tour="miplan-header"]',
    },
    // Tu plan: vencimiento, siguiente cobro y meses ganados (docs/180).
    { id: "timeline", title: t("tour_plan_timeline_title"), description: t("tour_plan_timeline_desc"), selector: '[data-tour="plan-timeline"]' },
    // Regala un mes, gana un mes, dentro de Mi Plan (docs/179, docs/181).
    { id: "invita", title: t("tour_invita_header_title"), description: t("tour_invita_header_desc"), selector: '[data-tour="invita-header"]' },
    { id: "invita-link", title: t("tour_invita_link_title"), description: t("tour_invita_link_desc"), selector: '[data-tour="invita-link"]' },
    { id: "invita-list", title: t("tour_invita_list_title"), description: t("tour_invita_list_desc"), selector: '[data-tour="invita-list"]' },
    { id: "invita-rules", title: t("tour_invita_rules_title"), description: t("tour_invita_rules_desc"), selector: '[data-tour="invita-rules"]' },
    ...(hasManageButton
      ? [
          {
            id: "manage",
            title: t("tour_miplan_manage_title"),
            description: t("tour_miplan_manage_desc"),
            selector: '[data-tour="miplan-manage"]',
          } as TourStep,
        ]
      : []),
    {
      id: "grid",
      title: t("tour_miplan_grid_title"),
      description: t("tour_miplan_grid_desc"),
      selector: '[data-tour="miplan-grid"]',
    },
    // Cancelar suscripción, borrar contenido y eliminar cuenta (docs/182).
    { id: "account", title: t("tour_miplan_account_title"), description: t("tour_miplan_account_desc"), selector: '[data-tour="miplan-account"]' },
    // Vencimiento, cuenta regresiva y pago programado (docs/165).
    {
      id: "expiry",
      title: t("tour_miplan_expiry_title"),
      description: t("tour_miplan_expiry_desc"),
      selector: '[data-tour="sidebar-plan"]',
    },
  ]

  const steps = onlyInvite ? allSteps.filter((s) => s.id.startsWith("invita")) : allSteps
  return <PageTour steps={steps} storageKey="tour_completed_mi-plan" />
}

export function ProcesarOrdenesTour() {
  const { t } = useLanguage()
  const steps: TourStep[] = [
    {
      id: "header",
      title: t("tour_procesar_header_title"),
      description: t("tour_procesar_header_desc"),
      selector: '[data-tour="procesar-header"]',
    },
    {
      id: "upload",
      title: t("tour_procesar_upload_title"),
      description: t("tour_procesar_upload_desc"),
      selector: '[data-tour="procesar-upload"]',
    },
    {
      id: "info",
      title: t("tour_procesar_info_title"),
      description: t("tour_procesar_info_desc"),
      selector: '[data-tour="procesar-info"]',
    },
  ]

  return <PageTour steps={steps} storageKey="tour_completed_procesar-ordenes" />
}

export function BusinessDetailTour({ hasScenarioSection }: { hasScenarioSection: boolean }) {
  const { t } = useLanguage()
  const { active: isMember } = useActiveMembership()
  // Hasta montar no se sabe si es invitado: no se abre ninguno de los dos recorridos antes.
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  if (!mounted) return null
  // Dueño (docs/263): solo un aviso corto. Funciona igual que el dashboard principal, con sus
  // cosas aparte, y cómo traer recetas con la migración. El invitado ve el recorrido completo.
  if (!isMember) {
    const intro: TourStep[] = [
      { id: "same", title: t("tour_business_intro_title"), description: t("tour_business_intro_desc"), selector: '[data-tour="business-header"]' },
      // docs/284: señala «Traer de mi espacio principal», que trae de una vez recetas e ingredientes.
      { id: "migrate", title: t("tour_business_migrate_title"), description: t("tour_business_migrate_desc"), selector: '[data-tour="business-bring"]' },
    ]
    return <PageTour steps={intro} storageKey="tour_completed_business-intro" />
  }
  const steps: TourStep[] = [
    {
      id: "header",
      title: t("tour_business_header_title"),
      description: t("tour_business_header_desc"),
      selector: '[data-tour="business-header"]',
    },
    {
      id: "modules",
      title: t("tour_business_modules_title"),
      description: t("tour_business_modules_desc"),
      selector: '[data-tour="business-modules"]',
    },
    {
      id: "summary",
      title: t("tour_business_summary_title"),
      description: t("tour_business_summary_desc"),
      selector: '[data-tour="business-summary"]',
    },
    ...(hasScenarioSection
      ? [
          {
            id: "scenario",
            title: t("tour_business_scenario_title"),
            description: t("tour_business_scenario_desc"),
            selector: '[data-tour="business-scenario"]',
          } as TourStep,
        ]
      : []),
    {
      id: "activity",
      title: t("tour_business_activity_title"),
      description: t("tour_business_activity_desc"),
      selector: '[data-tour="business-activity"]',
    },
    {
      id: "notifications",
      title: t("tour_business_notifications_title"),
      description: t("tour_business_notifications_desc"),
      selector: '[data-tour="business-notifications"]',
    },
  ]

  return <PageTour steps={steps} storageKey="tour_completed_business-detail" />
}

export function NegociosTour() {
  const { t } = useLanguage()
  const steps: TourStep[] = [
    {
      id: "header",
      title: t("tour_negocios_header_title"),
      description: t("tour_negocios_header_desc"),
      selector: '[data-tour="negocios-header"]',
    },
    { id: "new", title: t("tour_negocios_new_title"), description: t("tour_negocios_new_desc"), selector: '[data-tour="negocios-new"]' },
    { id: "stats", title: t("tour_negocios_stats_title"), description: t("tour_negocios_stats_desc"), selector: '[data-tour="negocios-stats"]' },
    // docs/219: tocar un negocio abre su panel (acceder, desactivar, eliminar).
    { id: "card", title: t("tour_negocios_card_title"), description: t("tour_negocios_card_desc"), selector: "[data-business-card]" },
  ]

  return <PageTour steps={steps} storageKey="tour_completed_negocios" />
}
