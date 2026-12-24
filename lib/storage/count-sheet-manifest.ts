import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { countSheetSessionMatches } from "@/lib/pdf/count-sheet-scope"
import { hasFeatureAccess, hasPdfAccess, hasActiveMembership } from "@/lib/plan-access"
import { countSheetId, validateManifestRows, type CountManifestRow } from "@/lib/inventory-count-manifest"
const table = () => (getSupabaseBrowserClient() as any).from("inventory_count_sheets")
const normalizedScope = (businessId?: string | null) => businessId && businessId !== "main" ? businessId : null
export async function saveCountSheetManifest(userId: string, businessId: string | null, id: string, rows: CountManifestRow[]) {
  if (!countSheetId(id) || !hasFeatureAccess("inventory") || !hasPdfAccess("inventory","export") || !await countSheetSessionMatches(userId)) throw new Error("manifest-forbidden")
  validateManifestRows(rows)
  const scope = normalizedScope(businessId)
  let owner = userId
  if (scope) {
    const { data,error } = await getSupabaseBrowserClient().from("businesses").select("owner_id").eq("id",scope).single()
    if (error || !data?.owner_id) throw new Error("manifest-business")
    owner = data.owner_id
  }
  if (!await countSheetSessionMatches(userId)) throw new Error("session-changed")
  const {error} = await table().insert({id,owner_id:owner,business_id:scope,rows})
  if (error) throw new Error(error.message === "count-sheet-limit" ? "count-sheet-limit" : "manifest-save-failed")
  if (!await countSheetSessionMatches(userId)) throw new Error("session-changed")
}
export async function loadCountSheetManifest(userId: string, businessId: string | null | undefined, code: string): Promise<CountManifestRow[]> {
  const id = countSheetId(code)
  if (!id || !hasFeatureAccess("inventory") || !await countSheetSessionMatches(userId)) throw new Error("manifest-forbidden")
  const scope = normalizedScope(businessId)
  const q = table().select("id,rows").eq("id",id)
  const {data,error} = await (scope ? q.eq("business_id",scope) : q.is("business_id",null).eq("owner_id",userId)).maybeSingle()
  if (error || !data || !await countSheetSessionMatches(userId)) throw new Error("manifest-unavailable")
  return validateManifestRows(data.rows)
}

/** Only the actual owner can explicitly remove a saved paper binding. Stock,
 * historical counts and printed paper are unaffected. */
export async function deleteCountSheetManifest(userId:string,businessId:string|null|undefined,code:string) {
  const id=countSheetId(code)
  if (!id || hasActiveMembership() || !await countSheetSessionMatches(userId)) throw new Error("manifest-forbidden")
  const scope=normalizedScope(businessId)
  const q=table().delete().eq("id",id).eq("owner_id",userId)
  const {data,error}=await (scope?q.eq("business_id",scope):q.is("business_id",null)).select("id")
  if (error || data?.length!==1) throw new Error("manifest-delete-failed")
}
