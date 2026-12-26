/**
 * Tabla para comparar planes en /planes (docs/403). Cada fila sale de lib/plans.ts: una función
 * de pago se marca solo si está en `unlockedFeatures` del plan, y negocios y usuarios salen de
 * `getBusinessCreationLimit`/`maxUsers`. Las filas «todos» son funciones que no dependen del plan
 * (Ficha Técnica, subrecetas, bebidas, alérgenos, importar; ver DEFAULT_ALWAYS_ON_FEATURES).
 * Si cambia un plan, la tabla cambia sola; una fila nueva se agrega aquí con sus textos `pc_*`.
 */
import { getBusinessCreationLimit, planAllowsPdfBranding, type FeatureKey, type Plan } from "@/lib/plans"

export type ComparisonValue = boolean | number

export interface ComparisonRow {
  /** Clave del texto: `pc_row_<id>`. */
  id: string
  /** Página de la función, si tiene. */
  href?: string
  value: (plan: Plan) => ComparisonValue
}

export interface ComparisonGroup {
  id: "recipes" | "purchasing" | "sales" | "team"
  rows: ComparisonRow[]
}

const always = () => true
const has = (feature: FeatureKey) => (plan: Plan) => plan.unlockedFeatures.includes(feature)

export const PLAN_COMPARISON: ComparisonGroup[] = [
  {
    id: "recipes",
    rows: [
      { id: "recipe_sheets", href: "/caracteristicas/fichas-tecnicas", value: always },
      { id: "costing", href: "/caracteristicas/costeo", value: always },
      { id: "ingredient_usage", href: "/caracteristicas/ingredientes-inventario", value: always },
      { id: "subrecipes", href: "/caracteristicas/costeo", value: always },
      { id: "beverages", href: "/caracteristicas/fichas-tecnicas", value: always },
      { id: "allergens", href: "/caracteristicas/fichas-tecnicas", value: always },
      { id: "import", href: "/caracteristicas/importacion", value: always },
      { id: "waste_category", href: "/caracteristicas/ingredientes-inventario", value: has("merma") },
      { id: "waste_custom", href: "/caracteristicas/ingredientes-inventario", value: has("merma_custom") },
      { id: "price_import", href: "/caracteristicas/importacion", value: has("price_import") },
      { id: "pdf_admin", href: "/caracteristicas/fichas-tecnicas", value: has("pdf_admin") },
      { id: "pdf_branding", value: (plan) => planAllowsPdfBranding(plan.slug) },
    ],
  },
  {
    id: "purchasing",
    rows: [
      { id: "orders", href: "/caracteristicas/ordenes-compra", value: has("purchase_orders_manual") },
      { id: "orders_auto", href: "/caracteristicas/ordenes-compra", value: has("purchase_orders_auto") },
      { id: "inventory", href: "/caracteristicas/ingredientes-inventario", value: has("inventory") },
      { id: "count_sheet", href: "/caracteristicas/ingredientes-inventario", value: has("inventory") },
      { id: "menus", href: "/caracteristicas/menus", value: has("menus") },
      { id: "service_card", href: "/caracteristicas/menus", value: has("menus") },
    ],
  },
  {
    id: "sales",
    rows: [
      { id: "invoices", value: has("invoices") },
      { id: "manual_sales", href: "/caracteristicas/ventas-pos", value: has("manual_sales") },
      { id: "quotes", value: has("bookings") },
      { id: "reports", href: "/caracteristicas/estadisticas", value: has("stats_panorama") },
      { id: "report_pdf", href: "/caracteristicas/estadisticas", value: (plan) => has("stats_panorama")(plan) && has("pdf_admin")(plan) },
      { id: "finance", href: "/caracteristicas/finanzas", value: has("stats_finance") },
      { id: "pos", href: "/caracteristicas/ventas-pos", value: has("pos") },
      { id: "pos_pro", href: "/caracteristicas/ventas-pos", value: has("pos_pro") },
      { id: "live_service", href: "/caracteristicas/ventas-pos", value: has("pos_pro") },
    ],
  },
  {
    id: "team",
    rows: [
      { id: "businesses", value: (plan) => getBusinessCreationLimit(plan) },
      { id: "users", value: (plan) => plan.maxUsers },
      { id: "team", value: has("team") },
    ],
  },
]
