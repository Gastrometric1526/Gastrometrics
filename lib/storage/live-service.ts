import { createClient } from "@supabase/supabase-js"
import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { requireSupabaseEnv } from "@/lib/supabase/env"
import { parseLiveServiceRow, type LiveServiceCard, type ServiceCommand } from "@/lib/live-service"

export interface LiveServiceScope { userId: string; businessId: string; active: () => boolean }
export class LiveServiceError extends Error {
  constructor(public readonly reason: "scope" | "offline" | "denied" | "conflict" | "missing" | "invalid" | "load" | "uncertain") { super(reason) }
}
const dbBusiness = (id: string) => id === "main" ? null : id
async function scopedClient(scope: LiveServiceScope) {
  if (!scope.active() || !scope.userId || !scope.businessId) throw new LiveServiceError("scope")
  if (typeof navigator !== "undefined" && !navigator.onLine) throw new LiveServiceError("offline")
  const {data,error} = await getSupabaseBrowserClient().auth.getSession()
  if (error || data.session?.user.id !== scope.userId || !scope.active()) throw new LiveServiceError("scope")
  const token=data.session.access_token
  const {url,anonKey}=requireSupabaseEnv()
  // Pin the token to this scope; don't retry with a subsequently switched user.
  return createClient(url,anonKey,{accessToken:async()=>{
    if(!scope.active()) throw new LiveServiceError("scope")
    return token
  },auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}})
}
async function assertCurrent(scope: LiveServiceScope) {
  const {data,error}=await getSupabaseBrowserClient().auth.getSession()
  if (error||data.session?.user.id!==scope.userId||!scope.active()) throw new LiveServiceError("scope")
}
function classify(error: {code?:string;message?:string}|null, write: boolean) {
  if (!error) return new LiveServiceError(write?"uncertain":"load")
  if (["PGRST205","PGRST202","42P01","42883"].includes(error.code||"")) return new LiveServiceError("missing")
  if (["42501","PGRST301"].includes(error.code||"")) return new LiveServiceError("denied")
  if (["40001","23505","P0002"].includes(error.code||"")) return new LiveServiceError("conflict")
  if (error.code?.startsWith("22")||error.code==="23514") return new LiveServiceError("invalid")
  return new LiveServiceError(write?"uncertain":"load")
}
export async function fetchLiveServiceCards(scope: LiveServiceScope): Promise<LiveServiceCard[]> {
  const db=await scopedClient(scope)
  // Server resolves the owner, checks plan/parts, and explicitly denies changed
  // permissions instead of returning a misleading empty RLS-filtered array.
  const {data,error}=await db.rpc("live_service_list",{p_business:dbBusiness(scope.businessId)})
  await assertCurrent(scope)
  if(error) throw classify(error,false)
  if(!Array.isArray(data)||data.length>200) throw new LiveServiceError("load") // never present a truncated board as complete
  try {return data.map(parseLiveServiceRow)} catch {throw new LiveServiceError("load")}
}
export async function mutateLiveServiceCard(scope: LiveServiceScope, id:string, revision:number|null, command:ServiceCommand):Promise<LiveServiceCard> {
  const db=await scopedClient(scope)
  let result: Awaited<ReturnType<typeof db.rpc>>
  try {result=await db.rpc("live_service_mutate",{p_card_id:id,p_business:dbBusiness(scope.businessId),p_expected_revision:revision,p_command:command})}
  catch {throw new LiveServiceError("uncertain")}
  await assertCurrent(scope)
  if(result.error) throw classify(result.error,true)
  try {return parseLiveServiceRow(result.data)} catch {throw new LiveServiceError("uncertain")}
}
