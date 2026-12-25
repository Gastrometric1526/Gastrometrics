import { NextResponse } from "next/server"
import { getSupabaseServerClient } from "@/lib/supabase/server"
import { parseScannerMetric, scannerBrowserFamily } from "@/lib/scanner-metrics"
export const dynamic = "force-dynamic"
export async function POST(request:Request) {
  const json=(ok:boolean,status:number)=>NextResponse.json({ok},{status,headers:{"Cache-Control":"private, no-store"}})
  const client=getSupabaseServerClient()
  const {data:{user},error:authError}=await client.auth.getUser()
  if(authError||!user)return json(false,401)
  let parsed
  try {
    const raw=await request.text()
    if(raw.length>2048)return json(false,400)
    parsed=parseScannerMetric(JSON.parse(raw))
  } catch{return json(false,400)}
  if(!parsed)return json(false,400)
  const rpc=client as unknown as {rpc:(name:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown,error:unknown}>}
  try {
    const {data,error}=await rpc.rpc("scanner_metric_record",{
      p_business:parsed.businessId,p_context:parsed.context,p_outcome:parsed.outcome,p_method:parsed.method,
      p_count:parsed.count,p_duration:parsed.durationMs??null,p_error:parsed.error??"none",
      p_browser:scannerBrowserFamily(request.headers.get("user-agent")??""),
    })
    return error||data!==true?json(false,503):json(true,200)
  } catch {return json(false,503)}
}
