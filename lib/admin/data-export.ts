/**
 * Exportación completa de /admin (pedido del dueño, docs/250): todo lo que la app guarda, sin
 * recortes, en un ZIP con un archivo por tabla. Esta es la parte pura. El informe en PDF
 * (full-report.ts) sigue siendo el resumen para leer.
 *
 * Una tabla nueva debe sumarse a EXPORT_TABLES o a EXCLUDED_EXPORT_TABLES con su motivo.
 * Secretos fuera: contraseñas, tokens de invitación, claves de aparatos y estado de seguridad.
 */

export interface ExportTable {
  name: string
  /** Columnas con orden estable, para que las páginas no repitan ni salten filas. */
  order: string[]
}

const byId = (name: string): ExportTable => ({ name, order: ["id"] })

export const EXPORT_TABLES: ExportTable[] = [
  byId("profiles"),
  { name: "account_plans", order: ["account_id"] },
  byId("businesses"),
  { name: "business_members", order: ["business_id", "user_id"] },
  { name: "business_invites", order: ["token"] },
  byId("team_members"),
  byId("ingredients"),
  byId("recipes"),
  byId("recipes_trash"),
  { name: "recipe_drafts", order: ["user_id", "business_key"] },
  byId("inventory_items"),
  byId("inventory_snapshots"),
  byId("inventory_count_sheets"),
  byId("menus"),
  byId("purchase_orders"),
  byId("invoices"),
  byId("sales_imports"),
  byId("pos_column_mappings"),
  byId("dish_name_mappings"),
  byId("pos_data"),
  byId("live_service_cards"),
  byId("products"),
  byId("activity_log"),
  byId("product_events"),
  byId("page_views"),
  { name: "user_presence", order: ["user_id"] },
  byId("feedback"),
  byId("support_conversations"),
  byId("support_messages"),
  byId("activation_emails_sent"),
  byId("engagement_emails_sent"),
  byId("reengagement_emails_sent"),
  // Personas con acceso a /admin (docs/282).
  { name: "admin_members", order: ["email"] },
  // Solicitudes para recuperar una cuenta (docs/285).
  byId("account_recovery_requests"),
  // docs/457: solicitudes de devolución (solo referencias de Stripe, nunca datos de tarjeta).
  byId("refund_requests"),
  // Intentos fallidos de entrada, guardados como hash (docs/312, migración 0042).
  { name: "security_rate_limits", order: ["key"] },
  // Avisos de Stripe ya procesados (docs/377, migración 0043).
  byId("stripe_events"),
  byId("url_import_reservations"),
  // Seguimiento de cada cuenta (docs/451, migración 0052).
  { name: "admin_crm", order: ["account_id"] },
]

/** Security-only state is deliberately NOT included in the administrative download.
 * No table data, identifiers, payloads, or metadata from these sources leave via this route. */
export const EXCLUDED_EXPORT_TABLES = {
  purchase_receipt_operations: "Recepciones comerciales privadas: el informe admin solo usa agregados; el propietario puede exportar sus propias recepciones.",
  purchase_receipt_returns: "Devoluciones comerciales privadas: solo el propietario y su equipo autorizado consultan los registros detallados.",
  scanner_metric_daily: "Diagnostic counters contain internal actor identifiers and pseudonymous scope keys. Only aggregate summary is exposed.",
  pos_sync_receipts: "Registro interno de intentos POS y protección contra repetición; no se exportan identificadores de intentos.",
  workspace_pos_epochs: "Generaciones de seguridad POS; nunca se exportan tokens de generación.",
  workspace_recovery: "Puntos de recuperación privados; el contenido puede incluir tokens de invitación y datos de acceso.",
  barcode_providers: "Datos de proveedores privados; la cuenta permite su propia exportación, no el administrador global.",
  barcode_presentations: "Presentaciones comerciales del espacio privado; exportación disponible para su propietario.",
  barcode_aliases: "Códigos de barras y asociaciones privadas; el admin recibe solo métricas agregadas.",
  barcode_ingredient_providers: "Vínculos privados con proveedores; disponibles en el respaldo de su dueño.",
  barcode_trial_usage: "Registro interno del límite de prueba de escaneo; no se exportan identificadores de uso individuales.",
  refund_resolution_ledger: "Registro interno de conciliación e idempotencia; el resumen y las solicitudes comerciales están en refund_requests."
} as const

/** Fuentes que no son tablas: cuentas de acceso, Stripe y archivos guardados. */
export const EXTRA_SOURCES = [
  "auth_users",
  "stripe_customers",
  "stripe_subscriptions",
  "stripe_invoices",
  "stripe_charges",
  "backups_index",
  "push_devices",
] as const

export const EXPORT_SOURCES: string[] = [...EXPORT_TABLES.map((t) => t.name), ...EXTRA_SOURCES]

/** Columnas que nunca salen: el token de invitación da acceso a un negocio. */
const HIDDEN_COLUMNS: Record<string, string[]> = {
  business_invites: ["token"],
  pos_data: ["sync_attempt_id", "sync_epoch"],
  url_import_reservations: ["id", "claim_token", "request_fingerprint", "cached_result"],
}

/** Explicit projections avoid loading security-only contents from these tables. */
export const SAFE_EXPORT_COLUMNS: Record<string,string> = {
  business_invites: "business_id,role,created_at",
  pos_data: "id,business_id,owner_id,kind,updated_at,data",
  url_import_reservations: "account_id,month,status,created_at,committed_at",
  inventory_count_sheets: "id,owner_id,business_id,rows,created_at",
  live_service_cards: "id,owner_id,business_id,order_id,revision,data,created_at,updated_at,archived_at",
}

export type ExportRow = Record<string, unknown>

export function withoutHiddenColumns(table: string, rows: ExportRow[]): ExportRow[] {
  if (Object.prototype.hasOwnProperty.call(EXCLUDED_EXPORT_TABLES, table)) return []
  const hidden = HIDDEN_COLUMNS[table]
  if (!hidden) return rows
  return rows.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => !hidden.includes(key))))
}

/** Copia solo los campos pedidos: lo demás de Stripe o Auth no sale. */
export function pick(source: object, fields: string[]): ExportRow {
  const from = source as ExportRow
  return Object.fromEntries(fields.filter((field) => field in from).map((field) => [field, from[field]]))
}

export const AUTH_USER_FIELDS = [
  "id",
  "email",
  "phone",
  "created_at",
  "updated_at",
  "last_sign_in_at",
  "email_confirmed_at",
  "confirmed_at",
  "banned_until",
  "deleted_at",
  "user_metadata",
  "app_metadata",
]

/**
 * Cuántas filas caben en una respuesta. Vercel corta las respuestas de 4.5 MB y los mensajes
 * pueden traer adjuntos, así que la página se recorta por peso. Siempre devuelve al menos una.
 */
export function rowsThatFit(rows: ExportRow[], maxBytes: number): number {
  let bytes = 0
  for (let i = 0; i < rows.length; i++) {
    bytes += new TextEncoder().encode(JSON.stringify(rows[i])).length + 1
    if (bytes > maxBytes) return Math.max(i, 1)
  }
  return rows.length
}

export { rowsToCsv } from "@/lib/safe-csv"

export interface ExportResult {
  source: string
  rows: number
  /** Filas que la base dice tener; null si la fuente no da un total. */
  total: number | null
  error: string | null
}

/** Una fuente quedó incompleta si falló o si trajo menos filas que las que había. */
export function isIncomplete(result: ExportResult): boolean {
  return Boolean(result.error) || (result.total !== null && result.rows < result.total)
}

export function exportReadme(results: ExportResult[], dateLabel: string): string {
  const incomplete = results.filter(isIncomplete)
  const lines = [
    "GastroMetrics: exportación completa",
    `Fecha: ${dateLabel}`,
    "",
    incomplete.length === 0
      ? "Estado: completa. Todas las fuentes permitidas se descargaron sin errores."
      : `Estado: INCOMPLETA. Revisa ${incomplete.length} fuente(s) marcadas abajo.`,
    "",
    "Este archivo tiene datos personales de todas las cuentas. Guárdalo en un lugar seguro y bórralo cuando ya no lo necesites.",
    "",
    "Cada fuente viene en dos archivos dentro de la carpeta datos:",
    "- .json: copia de los campos autorizados, con los adjuntos autorizados donde se guardaron.",
    "- .csv: para abrir en Excel. Excel corta las celdas de más de 32 767 caracteres; para esas, usa el .json.",
    "",
    "No incluye: contraseñas, tokens de invitación, claves de aparatos, tokens internos de sincronización/reserva ni datos de tarjetas.",
    "Exclusiones deliberadas de seguridad (no son errores ni una copia de restauración):",
    ...Object.entries(EXCLUDED_EXPORT_TABLES).map(([table,reason])=>`- ${table}: ${reason}`),
    "backups_index lista los respaldos por cuenta; sus archivos se abren en /admin → Cuentas → Respaldos.",
    "",
    "Fuente | Filas | Estado",
    ...results.map((r) => {
      const state = r.error ? `ERROR: ${r.error}` : isIncomplete(r) ? `INCOMPLETA: había ${r.total}` : "completa"
      return `${r.source} | ${r.rows} | ${state}`
    }),
    "",
  ]
  return lines.join("\r\n")
}
