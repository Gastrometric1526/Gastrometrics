/** Read-only evidence of selected required schema surfaces. Presence does NOT prove
 * the entire migration, policies, triggers, restore/wipe safety or grants for clients. */
export type HealthProbe = { id: string; table: string; columns: string } | { id: string; table: string; rpc: string; args: Record<string, string | number> }
const emptyId = "00000000-0000-0000-0000-000000000000"
export const HEALTH_SCHEMA_PROBES: readonly HealthProbe[] = [
  { id: "0042", table: "security_rate_limits", columns: "key,count,window_start,locked_until" },
  { id: "0043", table: "stripe_events", columns: "id,type,received_at" },
  { id: "0049", table: "url_import_reservations", columns: "id,account_id,month,status" },
  { id: "0051", table: "products", columns: "id,business_id,owner_id,updated_at" },
  { id: "0052", table: "admin_crm", columns: "account_id,stage,updated_at" },
  { id: "0053", table: "refund_requests", columns: "id,account_id,status,refunded_cents,credit_cents" },
  { id: "0055", table: "url_import_reservations", columns: "requester_id,request_fingerprint,claim_token,cached_result" },
  { id: "0056", table: "refund_requests", columns: "billing_interval,paid_at,first_payment,eligible,note" },
  { id: "0058", table: "inventory_count_sheets", columns: "id,owner_id,business_id,created_at" },
  { id: "0059", table: "live_service_cards", columns: "id,owner_id,business_id,revision,archived_at" },
  { id: "0062", table: "pos_sync_receipts", columns: "actor_id,attempt_id,business_id,order_id,revision" },
  { id: "0062", table: "pos_data", columns: "sync_attempt_id" },
  // These tables are deliberately inaccessible even to service_role. Only their
  // explicitly granted, read-only status RPCs with synthetic inputs may be probed.
  { id: "0064", table: "workspace_recovery_status", rpc: "workspace_recovery_status", args: { p_account: emptyId } },
  { id: "0065", table: "refund_claim_status", rpc: "refund_claim_status", args: { p_id: emptyId } },
  { id: "0067", table: "engagement_emails_sent", columns: "delivery_status,provider_email_id,delivery_updated_at,delivery_error_code" },
  { id: "0069", table: "pos_data", columns: "sync_epoch" },
  { id: "0069", table: "pos_sync_receipts", columns: "workspace_owner_id" },
  { id: "0070", table: "barcode_providers", columns: "id,business_id,owner_id,archived_at" },
  { id: "0070", table: "barcode_presentations", columns: "id,business_id,owner_id,ingredient_key,unit,content,archived_at" },
  { id: "0070", table: "barcode_aliases", columns: "id,business_id,owner_id,entity_key,presentation_id,archived_at" },
  { id: "0070", table: "barcode_ingredient_providers", columns: "owner_id,business_id,ingredient_id,provider_id" },
  { id: "0071", table: "purchase_receipt_operations", columns: "id,owner_id,business_id,confirmed_at,stock_applied,tax_to_cost" },
  { id: "0072", table: "scanner_metric_summary", rpc: "scanner_metric_summary", args: { p_days: 1 } },
  { id: "0073", table: "purchase_receipt_returns", columns: "id,receipt_id,owner_id,business_id,confirmed_at,stock_applied" },
  { id: "0077", table: "workspace_settings_recovery_status", rpc: "workspace_settings_recovery_status", args: { p_account: emptyId } },
]

type QueryResult = { error: unknown; data?: unknown }
export interface HealthSchemaClient {
  from(table: string): { select(columns: string): { limit(value: number): PromiseLike<QueryResult> } }
  rpc(fn: string, args: Record<string, string | number>, options: { get: true }): PromiseLike<QueryResult>
}
function codeOnly(error: unknown): string {
  const code = (error as {code?: unknown} | null)?.code
  return typeof code === "string" && /^[A-Z0-9_]{1,30}$/i.test(code) ? code : "unavailable"
}
export async function checkHealthSchema(client: HealthSchemaClient) {
  // Small parallel batches limit load on PostgREST; no customer rows leave the DB.
  const output: { id: string; table: string; ok: boolean; code: string|null }[] = []
  for (let i=0;i<HEALTH_SCHEMA_PROBES.length;i+=6) {
    output.push(...await Promise.all(HEALTH_SCHEMA_PROBES.slice(i,i+6).map(async p=>{
      try {
        // GET is read-only in PostgREST (do not use HEAD: missing functions/tables can lose errors).
        const result = "rpc" in p ? await client.rpc(p.rpc,p.args,{get:true}) : await client.from(p.table).select(p.columns).limit(0)
        // Discard all RPC result data: report only capability health and safe code.
        return {id:p.id,table:p.table,ok:!result.error,code:result.error? codeOnly(result.error):null}
      } catch (error) {return {id:p.id,table:p.table,ok:false,code:codeOnly(error)}}
    })))
  }
  return output
}
