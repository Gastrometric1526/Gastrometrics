import { NextResponse } from "next/server"
import { getSupabaseServerClient } from "@/lib/supabase/server"
import { hashLimitKey } from "@/lib/durable-rate-limit"
import { supabaseLockClient } from "@/lib/services/cron-lock"
import { GUIDE_BY_ID } from "@/lib/contextual-guidance/catalog"
import { GUIDE_STATE_KEY, initialGuidance, canPresent, presented, finishGuidance, preferenceChanged, guidanceGap } from "@/lib/contextual-guidance/engine"
import { checkRateLimit } from "@/lib/rate-limit"
import { getBusinessCreationLimit, getPlanBySlug } from "@/lib/plans"
export const dynamic="force-dynamic"
const json=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{"Cache-Control":"no-store"}})
const deny=()=>json({ok:false})
const exact=(x:Record<string,unknown>,keys:string[])=>Object.keys(x).every(k=>keys.includes(k))
/** One shared claim for this account, with fail-closed locks in the existing private
 * rate-limit table. The short mutation lease serializes preference/finish/claim
 * operations across devices; the long claim gate independently enforces cadence.
 * No kitchen records are sent or persisted. */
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
  const setting=body.op==="settings"&&exact(body,["op","expectedUserId","preference"])&&(body.preference==="auto"||body.preference==="help"||body.preference==="off")?body.preference:null
  const finish=body.op==="finish"&&exact(body,["op","expectedUserId","id","shownAt","result"])&&typeof body.id==="string"&&GUIDE_BY_ID.has(body.id)&&typeof body.shownAt==="number"&&(body.result==="opened"||body.result==="dismissed")?{id:body.id,shownAt:body.shownAt,result:body.result as "opened"|"dismissed"}:null
  const g=body.op==="claim"&&exact(body,["op","expectedUserId","id"])&&typeof body.id==="string"?GUIDE_BY_ID.get(body.id):undefined
  if(!setting&&!finish&&!g)return json({ok:false},400)
  const initialMeta=user.user_metadata??{}
  const initialLegacy=initialMeta.gm_invites_off as {allOff?:boolean}|undefined
  if(g){
   if(g.chapter==="admin"||initialLegacy?.allOff===true||!canPresent(initialGuidance(initialMeta[GUIDE_STATE_KEY],false),g.id,Date.now(),user.created_at))return deny()
   const {data:presence,error:presenceError}=await sb.from("user_presence").select("total_active_seconds").eq("user_id",user.id).maybeSingle()
   const activeSeconds=Number(presence?.total_active_seconds)
   if(presenceError||!presence||!Number.isFinite(activeSeconds)||activeSeconds<(g.mode==="referral"||["equipo-02","cuenta-03","cuenta-07"].includes(g.id)?10800:600))return deny()
   if(g.id==="cuenta-03"){
    const [plan,businesses]=await Promise.all([
      sb.from("account_plans").select("plan_slug,plan_expires_at,extra_businesses").eq("account_id",user.id).maybeSingle(),
      sb.from("businesses").select("id",{count:"exact",head:true}).eq("owner_id",user.id),
    ])
    const expiry=plan.data?.plan_expires_at
    const cap=getBusinessCreationLimit(getPlanBySlug(expiry&&Date.parse(expiry)<=Date.now()?"foodie":plan.data?.plan_slug),plan.data?.extra_businesses??0)
    if(plan.error||businesses.error||businesses.count===null||businesses.count<1||businesses.count>=cap)return deny()
   }
  }
  const lock=supabaseLockClient()
  if(!lock.releaseOwnedLock)return deny()
  const mutex=hashLimitKey("contextual-guidance:mutation:"+user.id)
  const now=Date.now(),at=new Date(now).toISOString(),lease=new Date(now+120_000).toISOString()
  if(await lock.insertLock(mutex,lease)!=="ok"&&!await lock.takeExpiredLock(mutex,lease,at))return json({ok:false,retryable:true},409)
  try {
   // All mutations reread AFTER taking the same per-account lease.
   const fresh=await sb.auth.getUser()
   if(fresh.error||fresh.data.user?.id!==user.id||Date.now()>=now+115_000)return deny()
   const meta=fresh.data.user.user_metadata??{},legacy=meta.gm_invites_off as {allOff?:boolean}|undefined
   const state=initialGuidance(meta[GUIDE_STATE_KEY],legacy?.allOff===true)
   if(setting){
    const next=preferenceChanged(state,setting,Date.now())
    const old=meta.gm_invites_off&&typeof meta.gm_invites_off==="object"?meta.gm_invites_off:{}
    const result=await sb.auth.updateUser({data:{[GUIDE_STATE_KEY]:next,gm_invites_off:{...old,allOff:setting!=="auto",at:next.at}}})
    return result.error||result.data.user?.id!==user.id?deny():json({ok:true,state:next})
   }
   if(finish){
    const next=finishGuidance(state,finish.id,finish.shownAt,finish.result,Date.now())
    if(next===state)return json({ok:true,state})
    const result=await sb.auth.updateUser({data:{[GUIDE_STATE_KEY]:next}})
    return result.error||result.data.user?.id!==user.id?deny():json({ok:true,state:next})
   }
   if(!g||legacy?.allOff===true||!canPresent(state,g.id,Date.now(),user.created_at))return deny()
   const shownAt=Date.now(),key=hashLimitKey("contextual-guidance:account:"+user.id),until=new Date(shownAt+guidanceGap(user.created_at,shownAt)).toISOString()
   if(await lock.insertLock(key,until)!=="ok"&&!await lock.takeExpiredLock(key,until,new Date(shownAt).toISOString()))return deny()
   if(Date.now()>=now+115_000)return deny()
   const next=presented(state,g.id,shownAt)
   const result=await sb.auth.updateUser({data:{[GUIDE_STATE_KEY]:next}})
   if(result.error||result.data.user?.id!==user.id)return deny()
   return json({ok:true,state:next,shownAt})
  }finally{
   // Conditional expiration: a late response cannot release somebody else's lease.
   try{await lock.releaseOwnedLock(mutex,lease,new Date(Date.now()-1).toISOString())}catch{}
  }
 } catch{return deny()}
}
