import { NextResponse } from "next/server"
import { getSupabaseServerClient } from "@/lib/supabase/server"
import { hashLimitKey } from "@/lib/durable-rate-limit"
import { supabaseLockClient } from "@/lib/services/cron-lock"
import { GUIDE_BY_ID } from "@/lib/contextual-guidance/catalog"
import { GUIDE_STATE_KEY, initialGuidance, canPresent, presented, finishGuidance, preferenceChanged, guidanceGap } from "@/lib/contextual-guidance/engine"
import { checkRateLimit } from "@/lib/rate-limit"
export const dynamic="force-dynamic"
const json=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{"Cache-Control":"no-store"}})
const deny=()=>json({ok:false})
const exact=(x:Record<string,unknown>,keys:string[])=>Object.keys(x).every(k=>keys.includes(k))
/** One shared claim for this account, with a fail-closed lock in the existing private
 * rate-limit table. No ingredients, recipes, staff or business IDs are sent. The
 * preference/seen IDs are own-account metadata; they never grant entitlements. */
export async function POST(request:Request) {
 try {
  if(Number(request.headers.get("content-length")||0)>2048)return json({ok:false},413)
  const raw=await request.text();if(new TextEncoder().encode(raw).length>2048)return json({ok:false},413)
  const body=JSON.parse(raw) as Record<string,unknown>
  if(!body||typeof body!=="object"||Array.isArray(body))return json({ok:false},400)
  const sb=getSupabaseServerClient()
  const {data:{user},error}=await sb.auth.getUser()
  if(error||!user)return json({ok:false},401)
  if(body.expectedUserId!==user.id)return json({ok:false},409)
  if(!checkRateLimit("guidance:"+user.id,{maxAttempts:12,windowMs:60_000,lockoutMs:60_000}).allowed)return json({ok:false},429)
  const meta=user.user_metadata??{}
  const legacy=meta.gm_invites_off as {allOff?:boolean}|undefined
  const state=initialGuidance(meta[GUIDE_STATE_KEY],legacy?.allOff===true)
  const now=Date.now()
  if(body.op==="settings"&&exact(body,["op","expectedUserId","preference"])&&(body.preference==="auto"||body.preference==="help"||body.preference==="off")){
   const next=preferenceChanged(state,body.preference,now)
   const old=meta.gm_invites_off&&typeof meta.gm_invites_off==="object"?meta.gm_invites_off:{}
   const {error}=await sb.auth.updateUser({data:{[GUIDE_STATE_KEY]:next,gm_invites_off:{...old,allOff:body.preference!=="auto",at:now}}})
   return error?deny():json({ok:true,state:next})
  }
  if(body.op==="finish"&&exact(body,["op","expectedUserId","id","shownAt","result"])&&typeof body.id==="string"&&GUIDE_BY_ID.has(body.id)&&typeof body.shownAt==="number"&&(body.result==="opened"||body.result==="dismissed")){
   const next=finishGuidance(state,body.id,body.shownAt,body.result,now)
   if(next===state)return json({ok:true,state})
   const {error}=await sb.auth.updateUser({data:{[GUIDE_STATE_KEY]:next}})
   return error?deny():json({ok:true,state:next})
  }
  if(body.op!=="claim"||!exact(body,["op","expectedUserId","id"])||typeof body.id!=="string")return json({ok:false},400)
  const g=GUIDE_BY_ID.get(body.id)
  if(!g||g.mode==="manual"||g.chapter==="admin"||legacy?.allOff===true||!canPresent(state,g.id,now,user.created_at))return deny()
  // Existing aggregate presence counter, read only the signed-in user's row.
  const {data:presence,error:presenceError}=await sb.from("user_presence").select("total_active_seconds").eq("user_id",user.id).maybeSingle()
  if(presenceError||!presence||Number(presence.total_active_seconds)<(g.mode==="referral"?10800:600))return deny()
  const lock=supabaseLockClient(),key=hashLimitKey("contextual-guidance:account:"+user.id)
  const until=new Date(now+guidanceGap(user.created_at,now)).toISOString(),at=new Date(now).toISOString()
  const first=await lock.insertLock(key,until)
  if(first!=="ok"&&!await lock.takeExpiredLock(key,until,at))return deny()
  // Re-read after the atomic account lock, in case this user's preferences changed.
  const fresh=await sb.auth.getUser()
  if(fresh.error||fresh.data.user?.id!==user.id)return deny()
  const freshMeta=fresh.data.user.user_metadata??{}
  const freshLegacy=freshMeta.gm_invites_off as {allOff?:boolean}|undefined
  const current=initialGuidance(freshMeta[GUIDE_STATE_KEY],freshLegacy?.allOff===true)
  if(freshLegacy?.allOff===true||!canPresent(current,g.id,now,user.created_at))return deny()
  const next=presented(current,g.id,now)
  const result=await sb.auth.updateUser({data:{[GUIDE_STATE_KEY]:next}})
  if(result.error||result.data.user?.id!==user.id)return deny()
  return json({ok:true,state:next,shownAt:now})
 } catch{return deny()}
}
