import { createHash } from "node:crypto"
import { NextResponse } from "next/server"
import { getSupabaseServerClient } from "@/lib/supabase/server"
import { selectAllById } from "@/lib/supabase/select-all-by-id"
import { snapshotEntitlement } from "@/lib/offline/snapshot-entitlement"
import { makeOfflineSnapshot } from "@/lib/offline/snapshot-data"
export const dynamic="force-dynamic"
const headers={"Cache-Control":"private, no-store, max-age=0","Pragma":"no-cache"}
const respond=(body:unknown,status=200)=>NextResponse.json(body,{status,headers})
export async function GET(request:Request){
  try{
    const db=getSupabaseServerClient()
    const {data:{user},error:authError}=await db.auth.getUser()
    if(authError||!user)return respond({error:"unauthorized"},401)
    const b=new URL(request.url).searchParams.get("business")||"main"
    if(b.length>200)return respond({error:"invalid_scope"},400)
    if(b!=="main"){
      // The exact owner only, never invited users or cost-enabled team members.
      const owner=await db.from("businesses").select("id").eq("id",b).eq("owner_id",user.id).maybeSingle()
      if(owner.error)throw owner.error
      if(!owner.data)return respond({error:"forbidden"},403)
    }
    const authorization=async()=>{
      const rpc=(db as unknown as {rpc:(name:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown,error:unknown}>})
      const [r,planRow,locked]=await Promise.all([
        rpc.rpc("pos_workspace_epoch",{p_business:b==="main"?null:b}),
        db.from("account_plans").select("plan_slug,plan_expires_at,cancel_at_period_end,current_period_end").eq("account_id",user.id).maybeSingle(),
        b==="main"?Promise.resolve({data:false,error:null}):rpc.rpc("business_is_locked",{target_business_id:b}),
      ])
      if(r.error||typeof r.data!=="string"||planRow.error||locked.error||typeof locked.data!=="boolean")throw new Error("authorization_unavailable")
      const entitlement=snapshotEntitlement(planRow.data)
      // Changes to the recovery epoch, effective plan, known expiry, privileges or
      // locked business status invalidate previously encrypted copies.
      const epoch=createHash("sha256").update(JSON.stringify([2,r.data,entitlement,locked.data])).digest("hex")
      return {epoch,locked:locked.data,...entitlement}
    }
    const before=await authorization()
    if(before.locked)return respond({error:"forbidden"},403)
    if(new URL(request.url).searchParams.get("check")==="1")return respond({userId:user.id,businessId:b,epoch:before.epoch,capabilities:before.capabilities})
    const [recipes,inventory,menus]=await Promise.all([
      selectAllById(()=>{const q=db.from("recipes").select("id,name,classification,data").eq("owner_id",user.id);return b==="main"?q.is("business_id",null):q.eq("business_id",b)}),
      before.capabilities.inventory?selectAllById(()=>{const q=db.from("inventory_items").select("id,data").eq("owner_id",user.id);return b==="main"?q.is("business_id",null):q.eq("business_id",b)}):Promise.resolve([]),
      before.capabilities.menus?selectAllById(()=>{const q=db.from("menus").select("id,name,data").eq("owner_id",user.id);return b==="main"?q.is("business_id",null):q.eq("business_id",b)}):Promise.resolve([]),
    ])
    const after=await authorization()
    if(after.locked||after.epoch!==before.epoch)return respond({error:"workspace_changed"},409)
    const now=Date.now()
    const expiresAt=Math.min(now+24*60*60*1000,before.validUntil??Infinity)
    if(expiresAt<=now)return respond({error:"workspace_changed"},409)
    const snapshot={schema:2,userId:user.id,businessId:b,epoch:before.epoch,capabilities:before.capabilities,createdAt:now,expiresAt,...makeOfflineSnapshot(recipes,inventory,menus)}
    if(JSON.stringify(snapshot).length>5_000_000)return respond({error:"snapshot_too_large"},413)
    return respond(snapshot)
  }catch{return respond({error:"snapshot_unavailable"},503)}
}
