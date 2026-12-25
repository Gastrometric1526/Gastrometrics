/** Deliberately narrow owner feed: do not expose document names, details, customers, or metadata. */
import type { TranslationKey } from "@/lib/i18n/translations"

export const TEAM_ACTIVITY_MODULE_LABELS = {
  ficha_tecnica: "nav_ficha_tecnica", recetas: "nav_mis_recetas", ingredientes: "nav_ingredientes",
  inventario: "nav_inventario", equipo: "nav_equipo", menus: "nav_menus", mep: "nav_mep",
  ordenes_compra: "nav_ordenes_compra", estadisticas: "nav_ventas", ventas: "nav_ventas",
  salon: "nav_salon", merma: "team_activity_module_waste", negocios: "nav_negocios", pdf: "team_activity_pdf",
} as const satisfies Record<string, TranslationKey>

export const TEAM_ACTIVITY_ACTION_LABELS = {
  created: "team_activity_created", updated: "team_activity_updated", deleted: "team_activity_deleted",
  imported: "team_activity_imported", activated: "team_activity_activated", deactivated: "team_activity_deactivated",
  invited: "team_activity_invited", removed: "team_activity_removed", access_updated: "team_activity_access_updated",
  received: "team_activity_received", returned: "team_activity_returned", exported: "team_activity_exported",
} as const satisfies Record<string, TranslationKey>

export const TEAM_ACTIVITY_PDF_LABELS = {
  recipe: "nav_ficha_tecnica", menu: "nav_menus", mep: "nav_mep", cash_up: "nav_ventas", inventory: "nav_inventario",
  invoice: "team_activity_invoice", purchase_order: "nav_ordenes_compra", sales_history: "nav_ventas", schedule: "team_activity_schedule",
  reports: "nav_estadisticas", service_card: "team_activity_service_card",
} as const satisfies Record<string, TranslationKey>

export type TeamActivityModule = keyof typeof TEAM_ACTIVITY_MODULE_LABELS
export type TeamActivityAction = keyof typeof TEAM_ACTIVITY_ACTION_LABELS
export type TeamActivityPdfKind = keyof typeof TEAM_ACTIVITY_PDF_LABELS
export type TeamActivityBusiness = { id: string; name: string }
export type TeamActivityEvent = {
  id: number; actor: string | null; business: TeamActivityBusiness; module: TeamActivityModule;
  action: TeamActivityAction; pdfKind?: TeamActivityPdfKind; receipt?: {lines:number;unknownPrices:number;stockApplied:boolean}; createdAt: string
}
export type TeamActivityResult = { businesses: TeamActivityBusiness[]; events: TeamActivityEvent[] }
export type ActivitySource = { id: number; business_id: string | null; user_id: string; user_name: string; module: string; action: string; entity_label: string | null; created_at: string; receipt_line_count?:unknown; receipt_unknown_prices?:unknown; receipt_stock_applied?:unknown }

const own = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key)
// Historical client records used email where name was absent. Don't present email addresses.
const displayName = (value: string | null | undefined): string | null => {
  const name = value?.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 100)
  return name && !name.includes("@") ? name : null
}

/** Defense-in-depth: query also filters ownership, non-owner actor and allowed event types. */
export function reduceTeamActivity(rows: ActivitySource[], owned: TeamActivityBusiness[], roster: { invited_user_id: string | null; name: string | null }[], ownerId: string): TeamActivityEvent[] {
  const businesses = new Map(owned.map(b => [b.id, b]))
  const actors = new Map(roster.filter(row => row.invited_user_id).map(row => [row.invited_user_id, displayName(row.name)]))
  return rows.flatMap(row => {
    const business = row.business_id ? businesses.get(row.business_id) : undefined
    if (!business || row.user_id === ownerId || !own(TEAM_ACTIVITY_MODULE_LABELS, row.module) || !own(TEAM_ACTIVITY_ACTION_LABELS, row.action)) return []
    if ((row.module === "pdf") !== (row.action === "exported")) return []
    const module = row.module as TeamActivityModule
    const action = row.action as TeamActivityAction
    const pdfKind = module === "pdf" && row.entity_label && own(TEAM_ACTIVITY_PDF_LABELS, row.entity_label) ? row.entity_label as TeamActivityPdfKind : undefined
    const lineCount=row.receipt_line_count,unknownPrices=row.receipt_unknown_prices,stockApplied=row.receipt_stock_applied
    const receipt=module==="ordenes_compra"&&action==="received"&&typeof lineCount==="number"&&Number.isInteger(lineCount)&&lineCount>=1&&lineCount<=2000&&typeof unknownPrices==="number"&&Number.isInteger(unknownPrices)&&unknownPrices>=0&&unknownPrices<=lineCount&&typeof stockApplied==="boolean"
      ? {lines:lineCount,unknownPrices,stockApplied} : undefined
    return [{ id: row.id, actor: actors.get(row.user_id) || displayName(row.user_name), business, module, action, ...(pdfKind ? { pdfKind } : {}), ...(receipt ? {receipt}:{}), createdAt: row.created_at }]
  })
}
