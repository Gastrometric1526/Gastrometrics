"use client"
import {getSupabaseBrowserClient} from "@/lib/supabase/client"
import {hasActiveMembership,hasFeatureAccess} from "@/lib/plan-access"
import {getBusinessById} from "@/lib/storage/businesses"
/** Called only immediately before a verified contextual POS suggestion outside
 * /salon. Owner-scoped count of outstanding records, not order data. No kitchen,
 * guest, payment or ticket fields are fetched; uncertainty always suppresses. */
export async function verifyPosIdle(userId:string,businessId:string):Promise<boolean>{
 try{
  if(!navigator.onLine||hasActiveMembership()||!hasFeatureAccess("pos")||!userId)return false
  if(businessId!=="main"&&getBusinessById(businessId)?.ownerId!==userId)return false
  const sb=getSupabaseBrowserClient()
  const auth=await sb.auth.getUser()
  if(auth.error||auth.data.user?.id!==userId)return false
  let query=sb.from("pos_data").select("id",{count:"exact",head:true}).eq("kind","order")
  query=businessId==="main"?query.is("business_id",null).eq("owner_id",userId):query.eq("business_id",businessId)
  const {count,error}=await query
  const after=await sb.auth.getSession()
  return !error&&count===0&&!after.error&&after.data.session?.user.id===userId&&navigator.onLine&&!hasActiveMembership()&&hasFeatureAccess("pos")&&(businessId==="main"||getBusinessById(businessId)?.ownerId===userId)
 }catch{return false}
}
