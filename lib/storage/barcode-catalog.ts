import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import type {BarcodeCatalogRequest,BarcodeCatalogResult,BarcodeCatalogSnapshot,BarcodePage,BarcodeExportTable,BarcodeResolution} from "@/lib/barcode-catalog-contract"

export async function barcodeCatalog(request:BarcodeCatalogRequest,signal?:AbortSignal):Promise<BarcodeCatalogResult> {
  const response=await fetch("/api/barcode/catalog",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(request),cache:"no-store",signal})
  const body=await response.json().catch(()=>({}))
  if(!response.ok) throw new Error(typeof body.error==="string"?body.error:"barcode_unavailable")
  return body as BarcodeCatalogResult
}
export async function resolveCatalogBarcode(request:Extract<BarcodeCatalogRequest,{op:"resolve"}>):Promise<BarcodeResolution>{
  return await barcodeCatalog(request) as BarcodeResolution
}
export async function exportBarcodeCatalog(businessId:string|null,expectedUserId?:string):Promise<BarcodeCatalogSnapshot>{
  const db=getSupabaseBrowserClient()
  const initial=await db.auth.getUser()
  const userId=expectedUserId ?? initial.data.user?.id
  if(initial.error||!userId||initial.data.user?.id!==userId)throw new Error("barcode_session_changed")
  const validateSession=async()=>{const current=await db.auth.getUser();if(current.error||current.data.user?.id!==userId)throw new Error("barcode_session_changed")}

  const snapshot:BarcodeCatalogSnapshot={version:1,businessId:businessId==="main"?null:businessId,providers:[],presentations:[],aliases:[],associations:[]}
  for(const table of ["providers","presentations","aliases","associations"] as BarcodeExportTable[]){
    let after:string|undefined
    const seen=new Set<string>()
    const rows:Record<string,unknown>[]=[]
    for(;;){
      await validateSession()
      const page=await barcodeCatalog({op:"export",context:"ingredients",businessId,table,after,expectedUserId:userId}) as BarcodePage
      await validateSession()
      if(!Array.isArray(page.rows)) throw new Error("barcode_unavailable")
      for(const row of page.rows){if(typeof row.id!=="string"||seen.has(row.id))throw new Error("barcode_invalid_export");seen.add(row.id);rows.push(row)}
      if(!page.next)break
      if(page.next===after || !seen.has(page.next))throw new Error("barcode_invalid_export")
      after=page.next
    }
    Object.assign(snapshot,{[table]:rows})
  }
  return snapshot
}
