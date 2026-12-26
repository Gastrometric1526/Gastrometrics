import { getSupabaseAdminClient } from "@/lib/supabase/admin"
export const recoveryEnabled = () => process.env.VERIFIED_WORKSPACE_RECOVERY === "true"
// Do not permit a destructive wipe if support restoration itself is still paused.
export const supportRecoveryEnabled = () => recoveryEnabled() && process.env.VERIFIED_ADMIN_WORKSPACE_RESTORE === "true"
type Rpc = { rpc(name: string,args?: Record<string,unknown>): Promise<{data:unknown,error:unknown}> }
export async function recoveryRpc(name: string, args?: Record<string,unknown>) {
  const {data,error} = await (getSupabaseAdminClient() as unknown as Rpc).rpc(name,args)
  if (error) throw error
  return data
}
