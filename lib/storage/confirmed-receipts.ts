import { useEffect,useState } from "react"
import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { selectAllById } from "@/lib/supabase/select-all-by-id"
import { localDayOf } from "@/lib/date-format"
import type { ConfirmedReceipt, ConfirmedReceiptReturn } from "@/lib/confirmed-receipt-report"

export async function fetchConfirmedReceiptsForReport(businessId:string,userId:string,start:string|null,end:string|null):Promise<{receipts:ConfirmedReceipt[];returns:ConfirmedReceiptReturn[]}> {
  const client=getSupabaseBrowserClient()
  const {data:{user},error}=await client.auth.getUser()
  if(error||user?.id!==userId)throw Error("receipt-session")
  const db=client as unknown as {from:(name:string)=>any}
  const scoped=(table:string,columns:string)=>{
    let q=db.from(table).select(columns)
    q=businessId==="main"?q.is("business_id",null).eq("owner_id",userId):q.eq("business_id",businessId)
    if(start){const d=new Date(localDayOf(start)+"T00:00:00");if(Number.isFinite(d.getTime()))q=q.gte("confirmed_at",d.toISOString())}
    if(end){const d=new Date(localDayOf(end)+"T00:00:00");if(Number.isFinite(d.getTime())){d.setDate(d.getDate()+1);q=q.lt("confirmed_at",d.toISOString())}}
    return q
  }
  const [receipts,returns]=await Promise.all([
    selectAllById<ConfirmedReceipt>(()=>scoped("purchase_receipt_operations","id,order_id,currency,confirmed_at,stock_applied,lines,tax_to_cost")),
    selectAllById<ConfirmedReceiptReturn>(()=>scoped("purchase_receipt_returns","id,receipt_id,order_id,currency,confirmed_at,stock_applied,lines")),
  ])
  const {data:session,error:sessionError}=await client.auth.getUser()
  if(sessionError||session.user?.id!==userId)throw Error("receipt-context")
  return {receipts,returns}
}

/** null rows while loading/failed is explicitly not an empty ledger. */
export function useConfirmedReceiptsForFinance(businessId:string,userId:string|undefined,start:string|null,end:string|null,revision:number) {
  const key=JSON.stringify([businessId,userId,start,end,revision])
  const [snapshot,setSnapshot]=useState<{key:string;rows:ConfirmedReceipt[]|null;returns:ConfirmedReceiptReturn[]|null;loading:boolean}>({key:"",rows:null,returns:null,loading:true})
  const [retry,setRetry]=useState(0)
  useEffect(()=>{
    let live=true
    setSnapshot({key,rows:null,returns:null,loading:true})
    if(!userId){setSnapshot({key,rows:null,returns:null,loading:false});return}
    void fetchConfirmedReceiptsForReport(businessId,userId,start,end).then(data=>{if(live)setSnapshot({key,rows:data.receipts,returns:data.returns,loading:false})}).catch(()=>{if(live)setSnapshot({key,rows:null,returns:null,loading:false})})
    return()=>{live=false}
  },[key,businessId,userId,start,end,retry])
  return snapshot.key===key?{...snapshot,retry:()=>setRetry(n=>n+1)}:{rows:null,returns:null,loading:true,retry:()=>setRetry(n=>n+1)}
}

/** Full owner-only portability export, with private reference and exact receipt/return lines but no security fingerprint. */
export async function exportOwnedReceiptHistory(businessId:string|null,userId:string):Promise<{receipts:Record<string,unknown>[];returns:Record<string,unknown>[]}>{
 const c=getSupabaseBrowserClient();const current=await c.auth.getUser();if(current.error||current.data.user?.id!==userId)throw Error("receipt-context")
 const db=c as unknown as {from(name:string):any};const b=businessId==="main"?null:businessId
 const query=(table:string,columns:string)=>{const q=db.from(table).select(columns).eq("owner_id",userId);return b===null?q.is("business_id",null):q.eq("business_id",b)}
 const [receipts,returns]=await Promise.all([
  selectAllById<Record<string,unknown>&{id:string}>(()=>query("purchase_receipt_operations","id,business_id,actor_id,order_id,reference,currency,confirmed_at,stock_applied,lines,tax_to_cost")),
  selectAllById<Record<string,unknown>&{id:string}>(()=>query("purchase_receipt_returns","id,receipt_id,business_id,actor_id,order_id,currency,confirmed_at,stock_applied,reason,note,lines")),
 ])
 const latest=await c.auth.getUser();if(latest.error||latest.data.user?.id!==userId)throw Error("receipt-context")
 return {receipts,returns}
}
