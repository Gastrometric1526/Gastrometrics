import { NextResponse } from "next/server"
import { getSupabaseServerClient } from "@/lib/supabase/server"
import { selectAllById } from "@/lib/supabase/select-all-by-id"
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
    const epoch=async()=>{
      const rpc=(db as unknown as {rpc:(name:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown,error:unknown}>})
      const r=await rpc.rpc("pos_workspace_epoch",{p_business:b==="main"?null:b})
      if(r.error||typeof r.data!=="string")throw new Error("epoch_unavailable")
      return r.data
    }
    const before=await epoch()
    if(new URL(request.url).searchParams.get("check")==="1")return respond({userId:user.id,businessId:b,epoch:before})
    const [recipes,inventory,menus]=await Promise.all([
      selectAllById(()=>{const q=db.from("recipes").select("id,name,classification,data").eq("owner_id",user.id);return b==="main"?q.is("business_id",null):q.eq("business_id",b)}),
      selectAllById(()=>{const q=db.from("inventory_items").select("id,data").eq("owner_id",user.id);return b==="main"?q.is("business_id",null):q.eq("business_id",b)}),
      selectAllById(()=>{const q=db.from("menus").select("id,name,data").eq("owner_id",user.id);return b==="main"?q.is("business_id",null):q.eq("business_id",b)}),
    ])
    if(await epoch()!==before)return respond({error:"workspace_changed"},409)
    const now=Date.now()
    const snapshot={schema:1,userId:user.id,businessId:b,epoch:before,createdAt:now,expiresAt:now+24*60*60*1000,...makeOfflineSnapshot(recipes,inventory,menus)}
    if(JSON.stringify(snapshot).length>5_000_000)return respond({error:"snapshot_too_large"},413)
    return respond(snapshot)
  }catch{return respond({error:"snapshot_unavailable"},503)}
}
