// Catalogo de planes y matriz de funciones por plan. Fuente unica de verdad para
// /planes, el flujo de pago simulado, y el bloqueo real de funciones en la app
// (lib/plan-access.ts). Ver docs para el detalle de la conversacion que definio
// esta tabla — no cambiar los limites/features sin confirmar con el dueno del
// proyecto, es una decision de negocio, no un detalle tecnico.
//
// Los campos price/tagline/description/features/locked de abajo son el CONTENIDO EN
// ESPAÑOL por default — cualquier pantalla que muestre estos campos a un usuario real
// debe usar getLocalizedPlan()/getLocalizedPlans() (más abajo) en vez de leerlos
// directo de este array, para que se traduzcan según el idioma activo (ver
// lib/i18n/plans-content.ts). El nombre del plan (`name`) nunca se traduce — es una
// decisión explícita, son nombres propios de la marca.

import type { LanguageCode } from "@/lib/i18n/translations"
import { planContentByLanguage } from "@/lib/i18n/plans-content"

export type FeatureKey =
  | "merma"
  | "pdf_admin"
  | "purchase_orders_manual"
  | "purchase_orders_auto"
  | "inventory"
  | "menus"
  | "stats_panorama"
  // Registro manual de ventas (docs/90) — para negocios sin sistema de POS. A
  // propósito una llave SEPARADA de "stats_finance", no anidada dentro de esa pestaña:
  // se desbloquea un nivel más abajo (Chef de Partie) que Finanzas completas (Sous
  // Chef), confirmado con el dueño del proyecto — sin esto, alguien en Chef de Partie
  // no podría ni siquiera VER la pestaña donde viviría el registro manual.
  | "manual_sales"
  | "stats_finance"
  | "team"
  // Facturación a clientes (ver types/invoice.ts) — pedido explícito del dueño del
  // proyecto tras una pregunta real de un usuario. Mismo nivel que el PDF
  // administrativo y las órdenes de compra manuales: primer plan pago (Home Cook).
  | "invoices"
  // "recipes"/"ingredients" no son parte de la matriz de planes de arriba — Ficha
  // Técnica/Mis Recetas/Ingredientes están disponibles en TODOS los planes, incluido
  // Foodie gratis (ver DEFAULT_ALWAYS_ON_FEATURES en lib/plan-access.ts). Existen como
  // FeatureKey únicamente para poder restringirlas por persona en el panel de Equipo
  // (ver /equipo) — no aparecen en ningún Plan.unlockedFeatures.
  | "recipes"
  | "ingredients"
  // Igual que "recipes"/"ingredients": no es parte de la matriz de planes (exportar
  // PDF de receta en nivel empleado/normal, sin costos, es una función incluida
  // incluso en Foodie gratis — ver Plan.features de "foodie"). Existe como FeatureKey
  // únicamente para que la vista previa de Equipo pueda bloquear TODA exportación de
  // PDF para un miembro con pdfAccess "ninguno" (antes solo se bloqueaba el nivel
  // administrativo — alguien con "ninguno" podía igual exportar PDF de empleado/normal
  // sin ningún control, ver docs/referencia-sistema-de-importaciones.md sección 3.9).
  | "pdf_export"
  // Por plan (docs/153): importar (texto, Excel, PDF, fotos y tickets) es libre en todos
  // los planes; actualizar el precio de ingredientes que ya existen desde un ticket o una
  // lista (mantener los costos al día) es desde Home Cook.
  | "price_import"
  // Permisos de Equipo de docs/216: no están en la matriz de planes (se desbloquean con
  // "menus" y con "manual_sales"/"stats_finance", ver lib/team-access.ts planFeaturesFor);
  // existen para poder darlos o quitarlos por persona en /equipo.
  | "mep"
  | "sales_history"
  // Cuadre de caja (docs/217): se desbloquea con "manual_sales".
  | "cash_up"
  // POS propio (docs/268): salón, pedidos, cocina y cobro. Desde Sous Chef (decisión del dueño).
  | "pos"
  // POS profesional (docs/457, decisión del dueño): mesas, comandas a cocina, cuentas divididas y
  // horario. Sin él, «pos» es el POS Express (venta directa) de Chef de Partie.
  | "pos_pro"
  // Encargos y cotizaciones (docs/457): desde Home Cook, aunque el plan no tenga POS.
  | "bookings"
  // Merma (docs/272, pedido del dueño): «merma» = la merma por categoría, en TODOS los planes
  // (incluido Foodie); «merma_custom» = la merma personalizada por ingrediente (% o cantidad),
  // desde Home Cook. En Equipo, las dos se dan con el mismo permiso «merma».
  | "merma_custom"

export interface Plan {
  slug: string
  name: string
  price: string
  priceUsdCents: number
  tagline: string
  description: string
  features: string[]
  locked: string[]
  /** Retention/access limit for businesses already created, including after a downgrade. */
  maxBusinesses: number
  maxUsers: number
  unlockedFeatures: FeatureKey[]
  comingSoon?: boolean
  highlighted?: boolean
}

export const plans: Plan[] = [
  {
    slug: "foodie",
    name: "Foodie",
    price: "Gratis",
    priceUsdCents: 0,
    tagline: "Para empezar a organizar tus recetas",
    description: "Base de datos, fichas técnicas ilimitadas de comida y bebidas, merma por categoría y PDF de cocina.",
    features: [
      "Base de datos de ingredientes: consulta dónde se usa cada ingrediente",
      "Fichas técnicas ilimitadas de comida y de bebidas, con subrecetas, costo y precio de venta",
      "Importa tus recetas e ingredientes desde donde ya los tienes: Excel, PDF, texto, fotos y tickets",
      "Merma por categoría, con recálculo de tus recetas",
      "Exportar PDF de cocina (ingredientes y procedimiento, sin costos)",
      "Alérgenos y tipo de plato (vegano, sin gluten, con res…), con íconos en tus fichas y tu carta",
      "Importa recetas desde un enlace: 3 al mes",
    ],
    locked: [
      "Actualización de precios desde tickets o listas",
      "Merma personalizada por ingrediente",
      "PDF administrativo (con costos y rentabilidad)",
      "Facturación a clientes",
      "Órdenes de compra",
      "Inventario",
      "Menús",
      "Estadísticas y Finanzas",
      "Crear un negocio (desde Home Cook)",
    ],
    maxBusinesses: 1,
    maxUsers: 1,
    unlockedFeatures: ["merma"],
  },
  {
    slug: "home-cook",
    name: "Home Cook",
    price: "$15/mes",
    priceUsdCents: 1500,
    tagline: "Para quien ya calcula costos en serio",
    description: "Todo lo de Foodie, más merma personalizada, PDF administrativo, facturación, cotizaciones, registro de ventas y órdenes de compra manuales: del costo a la venta.",
    features: [
      "Todo lo del plan Foodie",
      "Crear 1 negocio separado de tu espacio personal",
      "Merma personalizada por ingrediente (% o cantidad)",
      "Facturación a clientes",
      "Órdenes de compra manuales",
      "PDF administrativo (con costos y rentabilidad)",
      "Actualiza precios con la foto del ticket o la lista de tu proveedor",
      "Recibir revisando contra la factura, devoluciones al proveedor y prueba de rendimiento por cortes",
      "Importa recetas desde un enlace: 5 al mes",
      "Registro manual de ventas y cuadre de caja",
      "Encargos y cotizaciones con PDF para tus clientes",
    ],
    locked: ["Inventario y auto-sugerencia de órdenes", "Menús", "Estadísticas y Finanzas avanzadas", "Multi-negocio"],
    maxBusinesses: 1,
    maxUsers: 1,
    unlockedFeatures: ["merma", "merma_custom", "purchase_orders_manual", "pdf_admin", "invoices", "price_import", "manual_sales", "bookings"],
  },
  {
    slug: "chef-de-partie",
    name: "Chef de Partie",
    price: "$35/mes",
    priceUsdCents: 3500,
    tagline: "Para operar una cocina completa",
    description: "Todo lo anterior, más inventario completo, órdenes automáticas, menús con su MEP y POS Express para vender directo.",
    features: [
      "Todo lo del plan Home Cook",
      "Inventario completo (stock y alertas)",
      "Inventario por menú, hojas QR y revisión de archivos/fotos",
      "Tarjetas de servicio imprimibles",
      "Reportes PDF completos o personalizados",
      "Órdenes de compra automáticas (desde menús y stock bajo)",
      "Menús completos (con escalado por PAX) y MEP por menú o por área de cocina",
      "1 negocio",
      "Estadísticas de uso (panorama, proveedores y merma)",
      "POS Express: venta directa con tus recetas y productos, cobro, tickets, caja y descuento de inventario (no emite facturas fiscales)",
      "Pronóstico de ventas, lista de lo que te falta y horario del personal (en tus negocios)",
      "Importa recetas desde un enlace: 10 al mes",
    ],
    locked: ["Finanzas completas (P&L, importación de POS, Menu Engineering)", "Multi-negocio", "Usuarios extra", "POS profesional (mesas, comandas a cocina, cuentas divididas y horario)"],
    maxBusinesses: 1,
    maxUsers: 1,
    unlockedFeatures: ["merma", "merma_custom", "purchase_orders_manual", "purchase_orders_auto", "pdf_admin", "invoices", "inventory", "menus", "stats_panorama", "manual_sales", "price_import", "bookings", "pos"],
  },
  {
    slug: "sous-chef",
    name: "Sous Chef",
    price: "$70/mes",
    priceUsdCents: 7000,
    tagline: "El control total de tu negocio",
    description:
      "Todo lo anterior, más el POS profesional, tu equipo con permisos y finanzas completas: P&L según los datos registrados, ventas de tu POS, Menu Engineering y varianza de precios de proveedores.",
    features: [
      "Todo lo del plan Chef de Partie",
      "Finanzas completas: P&L e importación del reporte de ventas de tu POS (Excel o CSV)",
      "POS profesional: mapa de mesas, pedidos por silla con fotos y extras, comandas por partida, servicio digital, cuentas divididas y horario (no emite facturas fiscales)",
      "Menu Engineering (Estrellas, Vacas, Puzzles, Perros)",
      "Varianza de precios de proveedores",
      "Presupuesto del mes, punto de equilibrio y costo de personal en Finanzas",
      "Dashboard financiero histórico",
      "Hasta 2 negocios sincronizados",
      "Hasta 2 usuarios: tú y 1 persona de tu equipo",
      "PDF con la marca de tu negocio, sin GastroMetrics",
      "Importa recetas desde un enlace, sin límite",
    ],
    locked: ["Multi-negocio masivo (+5)", "Soporte prioritario", "Más de 2 usuarios"],
    maxBusinesses: 2,
    maxUsers: 2,
    unlockedFeatures: ["merma", "merma_custom", "purchase_orders_manual", "purchase_orders_auto", "pdf_admin", "invoices", "inventory", "menus", "stats_panorama", "manual_sales", "stats_finance", "team", "price_import", "pos", "pos_pro", "bookings"],
    highlighted: true,
  },
  {
    slug: "chef-ejecutivo",
    name: "Chef Ejecutivo",
    price: "$120/mes",
    priceUsdCents: 12000,
    tagline: "Para grupos y cadenas",
    description: "Todo lo anterior, más hasta 5 negocios, 5 usuarios (tú y 4 personas de tu equipo), soporte prioritario y onboarding personalizado.",
    features: [
      "Todo lo del plan Sous Chef",
      "Hasta 5 negocios sincronizados",
      "Hasta 5 usuarios: tú y 4 personas de tu equipo",
      "Soporte prioritario",
      "Onboarding personalizado",
      "Importación de datos asistida",
      "Importa recetas desde un enlace, sin límite",
    ],
    locked: [],
    maxBusinesses: 5,
    maxUsers: 5,
    unlockedFeatures: ["merma", "merma_custom", "purchase_orders_manual", "purchase_orders_auto", "pdf_admin", "invoices", "inventory", "menus", "stats_panorama", "manual_sales", "stats_finance", "team", "price_import", "pos", "pos_pro", "bookings"],
    // Contratable directo desde docs/239 (pedido del dueño); antes `comingSoon: true` lo
    // dejaba solo con «Hablar con ventas».
  },
]

/** Marca exclusiva del negocio en PDF desde Sous Chef. No depende de que haya nombre/pie guardado. */
export const MIN_PDF_BRANDING_PLAN = "sous-chef"
export function planAllowsPdfBranding(slug: string | null | undefined): boolean {
  return slug === MIN_PDF_BRANDING_PLAN || slug === "chef-ejecutivo"
}

/** New named-business records require a paid-tier entitlement; main is not a row.
 * Do not use this quota for downgrade locking: maxBusinesses retains the existing
 * oldest-business access rule, preserving existing customer data and access.
 * Foodie overrides cannot grant creation without a paid-tier entitlement.
 */
export function getBusinessCreationLimit(plan: Plan, extraBusinesses = 0): number {
  return plan.priceUsdCents > 0 ? Math.max(0, plan.maxBusinesses + Math.max(0, extraBusinesses)) : 0
}

export function getPlanBySlug(slug: string | null | undefined): Plan {
  return plans.find((plan) => plan.slug === slug) ?? plans[0]
}

/**
 * Cuántas personas puede invitar a su equipo una cuenta con este plan. `maxUsers`
 * CUENTA AL DUEÑO (decisión del dueño del proyecto, docs/133): "hasta 2 usuarios" =
 * el dueño + 1 invitado, "hasta 5" = el dueño + 4. Más los asientos extra que /admin
 * le haya cedido a esa cuenta (account_plans.extra_team_seats, 0019). Antes de docs/133
 * el tope era una constante fija de 3 para cualquier plan, sin relación con maxUsers.
 * Única fuente de la regla: la usan lib/storage/team.ts (cliente) y
 * app/api/team/invite/route.ts (servidor).
 */
export function getTeamInviteLimit(plan: Plan, extraTeamSeats = 0): number {
  if (!plan.unlockedFeatures.includes("team")) return Math.max(extraTeamSeats, 0)
  return Math.max(plan.maxUsers - 1, 0) + Math.max(extraTeamSeats, 0)
}

// Combina un Plan (lógica de negocio, nunca traducida — unlockedFeatures/maxBusinesses/
// etc.) con su contenido traducible (precio, tagline, descripción, features/locked) del
// idioma activo — ver lib/i18n/plans-content.ts. El nombre del plan ("Foodie", "Chef
// Ejecutivo") nunca se traduce, a propósito — son nombres propios de la marca.
export function getLocalizedPlan(plan: Plan, language: LanguageCode): Plan {
  const localized = planContentByLanguage[language]?.[plan.slug]
  return localized ? { ...plan, ...localized } : plan
}

export function getLocalizedPlans(language: LanguageCode): Plan[] {
  return plans.map((plan) => getLocalizedPlan(plan, language))
}

/**
 * Recetas importadas desde un enlace por mes calendario (UTC), por cuenta que paga (decisión del
 * dueño, docs/398). null = sin límite. Solo cuentan las lecturas que salieron bien. El resto de
 * la importación (archivo, foto, texto, Excel) sigue abierta y sin cuota (docs/153).
 */
export const URL_IMPORT_MONTHLY_LIMIT: Record<string, number | null> = {
  foodie: 3,
  "home-cook": 5,
  "chef-de-partie": 10,
  "sous-chef": null,
  "chef-ejecutivo": null,
}
