import { NextResponse } from "next/server"
import { hasAdminSession } from "@/lib/admin-auth"
import { scannerMetricSummary } from "@/lib/scanner-metrics"
import { getSupabaseAdminClient } from "@/lib/supabase/admin"
export const dynamic = "force-dynamic"
export async function GET() {
  const headers={"Cache-Control":"private, no-store"}
  if(!(await hasAdminSession()))return NextResponse.json({error:"unauthorized"},{status:401,headers})
  try {
    const rpc=getSupabaseAdminClient() as unknown as {rpc:(name:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown,error:unknown}>}
    const {data,error}=await rpc.rpc("scanner_metric_summary",{p_days:30})
    const safe=scannerMetricSummary(data)
    if(error||!safe)throw Error("unavailable")
    return NextResponse.json(safe,{headers})
  }catch{return NextResponse.json({error:"unavailable"},{status:503,headers})}
}
