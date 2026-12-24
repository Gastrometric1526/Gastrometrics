import { NextResponse } from "next/server"
import { getSupabaseServerClient } from "@/lib/supabase/server"
import type { BarcodeCatalogRequest } from "@/lib/barcode-catalog-contract"

export const dynamic = "force-dynamic"
const maxBytes=4_000_000
const statusFor = (error:{code?:string;message?:string})=>{
  const msg=error.message ?? ""
  if (error.code==="42501") return {status:403,error:"barcode_forbidden"}
  if (msg==="barcode_trial_limit") return {status:409,error:"barcode_trial_limit"}
  if (error.code==="23505" || msg==="barcode_conflict") return {status:409,error:"barcode_conflict"}
  if (error.code==="42883" || error.code==="PGRST202" || error.code==="42P01") return {status:503,error:"barcode_unavailable"}
  if (error.code==="22P02" || error.code==="23514" || /^barcode_invalid_[a-z_]+$/.test(msg)) return {status:400,error:/^barcode_invalid_[a-z_]+$/.test(msg)?msg:"barcode_invalid_request"}
  return {status:503,error:"barcode_unavailable"}
}
export async function POST(request:Request) {
  try {
    const db=getSupabaseServerClient()
    const {data:{user},error:authError}=await db.auth.getUser()
    if (authError || !user) return NextResponse.json({error:"barcode_unauthenticated"},{status:401})
    const len=Number(request.headers.get("content-length")||0)
    if(len>maxBytes) return NextResponse.json({error:"barcode_invalid_request"},{status:413})
    const raw=await request.text()
    if(new TextEncoder().encode(raw).byteLength>maxBytes) return NextResponse.json({error:"barcode_invalid_request"},{status:413})
    let body:BarcodeCatalogRequest
    try { body=JSON.parse(raw) as BarcodeCatalogRequest } catch { return NextResponse.json({error:"barcode_invalid_request"},{status:400}) }
    if(!body || typeof body!=="object" || Array.isArray(body) || typeof body.op!=="string" || typeof body.context!=="string" ||
      !(body.businessId===null || (typeof body.businessId==="string" && body.businessId.length>0 && body.businessId.length<=200)))
      return NextResponse.json({error:"barcode_invalid_request"},{status:400})
    if(body.expectedUserId!==undefined && body.expectedUserId!==user.id) return NextResponse.json({error:"barcode_session_changed"},{status:409})
    const client=db as unknown as {rpc:(name:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown;error:{code?:string;message?:string}|null}>}
    const {data,error}=await client.rpc("barcode_catalog",{p_request:body})
    if(error){const result=statusFor(error);return NextResponse.json({error:result.error},{status:result.status})}
    if(!data || typeof data!=="object") return NextResponse.json({error:"barcode_unavailable"},{status:503})
    return NextResponse.json(data,{headers:{"Cache-Control":"no-store"}})
  } catch { return NextResponse.json({error:"barcode_unavailable"},{status:503}) }
}
