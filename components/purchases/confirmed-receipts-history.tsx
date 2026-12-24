"use client"

import {useEffect,useMemo,useRef,useState} from "react"
import {Button} from "@/components/ui/button"
import {Input} from "@/components/ui/input"
import {Label} from "@/components/ui/label"
import {NumericInput} from "@/components/ui/numeric-input"
import {Card,CardContent,CardHeader,CardTitle} from "@/components/ui/card"
import {useLanguage} from "@/contexts/language-context"
import {useAuth} from "@/contexts/auth-context"
import {hasFeatureAccess,hasPart,useFeatureAccess,usePart} from "@/lib/plan-access"
import {getSupabaseBrowserClient} from "@/lib/supabase/client"
import {selectAllById} from "@/lib/supabase/select-all-by-id"
import {beginReceiptScope,returnPurchaseReceipt,type ReceiptScope,type ReturnReceiptLine} from "@/lib/storage/purchase-receipts"
import type {ConfirmedReceipt,ConfirmedReceiptReturn} from "@/lib/confirmed-receipt-report"
import {RETURN_REASONS} from "@/lib/purchase-receipt"
import type {PurchaseReturnReason} from "@/types/purchase-order"
import type {Ingredient} from "@/types/ingredient"
import {getUnitLabel} from "@/lib/ingredient-labels"
import {formatDate} from "@/lib/date-format"
import {receiptValuationCopy} from "@/lib/i18n/receipt-valuation-copy"

type HistoryReceipt=ConfirmedReceipt&{reference:string|null}
type HistoryReturn=ConfirmedReceiptReturn&{reason:PurchaseReturnReason;note:string|null}
type History={receipts:HistoryReceipt[];returns:HistoryReturn[]}
type ReturnDraft={receipt:HistoryReceipt;scope:ReceiptScope;id:string}
type ReturnPayload={lines:ReturnReceiptLine[];reason:PurchaseReturnReason;note:string}
const allowedNow=()=>hasPart("info.costs")&&(hasFeatureAccess("purchase_orders_manual")||hasFeatureAccess("purchase_orders_auto"))
async function fetchHistory(businessId:string,userId:string):Promise<History>{
 const client=getSupabaseBrowserClient()
 const u=await client.auth.getUser()
 if(u.error||u.data.user?.id!==userId||!allowedNow())throw Error("scope")
 const db=client as unknown as {from(name:string):any}
 const query=(table:string,columns:string)=>{
  let q=db.from(table).select(columns).is("order_id",null)
  return businessId==="main"?q.is("business_id",null).eq("owner_id",userId):q.eq("business_id",businessId)
 }
 const [receipts,returns]=await Promise.all([
  selectAllById<HistoryReceipt>(()=>query("purchase_receipt_operations","id,order_id,currency,confirmed_at,stock_applied,lines,tax_to_cost,reference")),
  selectAllById<HistoryReturn>(()=>query("purchase_receipt_returns","id,receipt_id,order_id,currency,confirmed_at,stock_applied,lines,reason,note"))
 ])
 const after=await client.auth.getUser()
 if(after.error||after.data.user?.id!==userId||!allowedNow())throw Error("scope")
 return {receipts:receipts.sort((a,b)=>b.confirmed_at.localeCompare(a.confirmed_at)),returns:returns.sort((a,b)=>b.confirmed_at.localeCompare(a.confirmed_at))}
}
export function remainingReceiptQuantity(r:ConfirmedReceipt,index:number,returns:readonly ConfirmedReceiptReturn[]):number{
 const seen=new Set<string>()
 let returned=0
 for(const x of returns){
  if(x.receipt_id!==r.id||seen.has(x.id))continue
  seen.add(x.id)
  for(const l of x.lines)if(l.lineIndex===index)returned+=l.quantity
 }
 return Math.max(0,(r.lines[index]?.quantity??0)-returned)
}
/** An independent history of standalone confirmations; attached PO history stays in the existing order UI. */
export function ConfirmedReceiptsHistory({businessId,ingredients,providers=[]}:{businessId:string;ingredients:Ingredient[];providers?:readonly {id:string;name:string}[]}){
 const {user}=useAuth()
 const {t,language}=useLanguage()
 const manual=useFeatureAccess("purchase_orders_manual")===true,auto=useFeatureAccess("purchase_orders_auto")===true
 const costs=usePart("info.costs")===true,inventory=useFeatureAccess("inventory")===true
 const allowed=costs&&(manual||auto)
 const key=JSON.stringify([businessId,user?.id,allowed])
 const current=useRef(key);current.current=key
 useEffect(()=>{current.current=key;return()=>{current.current=""}},[key])
 // Key the stateful child: changing account/business/grants discards the old view immediately.
 if(!allowed||!user?.id)return null
 return <ReceiptHistoryPanel key={key} businessId={businessId} userId={user.id} ingredients={ingredients} providers={providers} inventory={inventory} active={()=>current.current===key&&!!allowedNow()} />
}
function ReceiptHistoryPanel({businessId,userId,ingredients,providers,inventory,active}:{businessId:string;userId:string;ingredients:Ingredient[];providers:readonly {id:string;name:string}[];inventory:boolean;active:()=>boolean}){
 const {t,language}=useLanguage(),copy=receiptValuationCopy[language]
 const [open,setOpen]=useState(false),[revision,setRevision]=useState(0),[history,setHistory]=useState<History|null>(null),[failed,setFailed]=useState(false),[limit,setLimit]=useState(12)
 const [draft,setDraft]=useState<ReturnDraft|null>(null),[quantities,setQuantities]=useState<Record<number,number>>({}),[reason,setReason]=useState<PurchaseReturnReason>("damaged"),[note,setNote]=useState("")
 const [busy,setBusy]=useState(false),[pending,setPending]=useState<ReturnPayload|null>(null),[message,setMessage]=useState<"error"|"uncertain"|"done"|null>(null)
 const busyRef=useRef(false),activeRef=useRef(active);activeRef.current=active
 useEffect(()=>{
  const update=()=>setRevision(n=>n+1)
  window.addEventListener("purchaseReceiptsUpdated",update)
  return()=>window.removeEventListener("purchaseReceiptsUpdated",update)
 },[])
 useEffect(()=>{
  if(!open)return
  let live=true;setHistory(null);setFailed(false)
  void fetchHistory(businessId,userId).then(h=>{if(live&&activeRef.current())setHistory(h)}).catch(()=>{if(live)setFailed(true)})
  return()=>{live=false}
 },[open,businessId,userId,revision])
 const byId=useMemo(()=>new Map(ingredients.map(i=>[i.id,i.name])),[ingredients])
 const supplierNames=useMemo(()=>new Map(providers.map(p=>[p.id,p.name])),[providers])
 const returnsById=useMemo(()=>{
  const result=new Map<string,HistoryReturn[]>()
  for(const r of history?.returns??[]){const group=result.get(r.receipt_id)??[];group.push(r);result.set(r.receipt_id,group)}
  return result
 },[history])
 const fmt=(n:number)=>n.toLocaleString(language,{maximumFractionDigits:6})
 const price=(n:number|null,currency:string|null)=>n===null||currency===null?copy.pending:`${fmt(n)} ${currency}`
 const name=(id:string)=>byId.get(id)??id
 const start=async(r:HistoryReceipt)=>{
  if(busyRef.current||!activeRef.current()||(r.stock_applied&&!inventory))return
  busyRef.current=true;setBusy(true);setMessage(null)
  try {
   const scope=await beginReceiptScope(userId,businessId)
   if(activeRef.current()){setDraft({receipt:r,scope,id:crypto.randomUUID()});setQuantities({});setReason("damaged");setNote("");setPending(null)}
  }catch{if(activeRef.current())setMessage("error")}
  finally{busyRef.current=false;if(activeRef.current())setBusy(false)}
 }
 const submit=async()=>{
  if(!draft||busyRef.current||!activeRef.current()||(draft.receipt.stock_applied&&!hasFeatureAccess("inventory")))return
  const lines=Object.entries(quantities).filter(([,q])=>q>0).map(([i,q])=>({lineIndex:Number(i),quantity:q}))
  if(!pending&&(!history||lines.some(l=>l.quantity>remainingReceiptQuantity(draft.receipt,l.lineIndex,returnsById.get(draft.receipt.id)??[]))))return
  const payload=pending??{lines,reason,note}
  if(!payload.lines.length)return
  busyRef.current=true;setBusy(true);setMessage(null)
  try{
   const result=await returnPurchaseReceipt({scope:draft.scope,operationId:draft.id,receiptId:draft.receipt.id,...payload})
   if(!activeRef.current())return
   if(result.status==="confirmed"){setDraft(null);setPending(null);setMessage("done");setRevision(n=>n+1)}
   else if(result.status==="uncertain"){setPending(payload);setMessage("uncertain")}
   else {setMessage("error");if(!pending)setDraft({...draft,id:crypto.randomUUID()})}
  }catch{if(activeRef.current()){setPending(payload);setMessage("uncertain")}}
  finally{busyRef.current=false;if(activeRef.current())setBusy(false)}
 }
 const selectedReturns=draft?returnsById.get(draft.receipt.id)??[]:[]
 return <Card data-testid="standalone-receipts-history">
  <CardHeader><CardTitle className="text-base"><button className="w-full text-left flex items-center justify-between gap-3 focus-visible:outline-ring" aria-expanded={open} onClick={()=>setOpen(!open)}>{t("receipt_history_title")}<span aria-hidden>{open?"−":"+"}</span></button></CardTitle></CardHeader>
  {open&&<CardContent className="space-y-3">
   <p className="text-sm text-muted-foreground">{t("receipt_history_desc")}</p>
   {message&&<p role="status" className={message==="done"?"text-sm":"text-sm text-warning"}>{message==="done"?t("return_toast_title"):message==="uncertain"?t("receipt_history_uncertain"):t("receipt_history_failed")}</p>}
   {draft&&<div className="border rounded-lg p-3 space-y-3" data-testid="standalone-return-draft">
    <h3 className="font-semibold">{t("return_confirm")} · {formatDate(draft.receipt.confirmed_at)}</h3>
    <div className="space-y-2 max-h-[45vh] overflow-y-auto">{draft.receipt.lines.map((l,i)=>{
     const max=remainingReceiptQuantity(draft.receipt,i,selectedReturns)
     const label=`${name(l.ingredientId)} · ${fmt(max)} ${getUnitLabel(l.unit,language)}`
     return <div key={i} className="rounded border p-2"><Label htmlFor={`receipt-return-${i}`} className="break-all">{label}</Label><NumericInput id={`receipt-return-${i}`} value={quantities[i]??""} onChange={v=>setQuantities(q=>({...q,[i]:Math.min(max,Math.max(0,Number(v)||0))}))} min={0} max={max} decimalPlaces={6} disabled={busy||!!pending||max<=0} aria-label={label}/></div>
    })}</div>
    <div className="grid gap-2 sm:grid-cols-2"><div><Label htmlFor="receipt-return-reason">{t("return_reason")}</Label><select id="receipt-return-reason" className="w-full border bg-background rounded-md p-2 min-h-10" value={reason} disabled={busy||!!pending} onChange={e=>setReason(e.target.value as PurchaseReturnReason)}>{RETURN_REASONS.map(r=><option key={r} value={r}>{t(`return_reason_${r}`)}</option>)}</select></div><div><Label htmlFor="receipt-return-note">{t("return_note")}</Label><Input id="receipt-return-note" maxLength={500} value={note} disabled={busy||!!pending} onChange={e=>setNote(e.target.value)}/></div></div>
    <p className="text-xs text-muted-foreground">{t("receipt_history_return_note")}</p>
    <div className="flex flex-wrap gap-2 justify-end"><Button variant="outline" disabled={busy||!!pending} onClick={()=>{setDraft(null);setMessage(null)}}>{t("common_cancel")}</Button><Button disabled={busy||(!pending&&(!history||!Object.values(quantities).some(q=>q>0)))} onClick={()=>void submit()}>{busy?t("common_loading"):pending?t("admin_ui_retry"):t("return_confirm")}</Button></div>
   </div>}
   {failed?<><p role="alert" className="text-sm">{t("receipt_report_unavailable")}</p><Button variant="outline" onClick={()=>setRevision(n=>n+1)}>{t("admin_ui_retry")}</Button></>:!history?<p className="text-sm" role="status">{t("common_loading")}</p>:history.receipts.length===0?<p className="text-sm">{t("receipt_report_empty")}</p>:history.receipts.slice(0,limit).map(r=>{
    const ret=returnsById.get(r.id)??[]
    return <details key={r.id} className="rounded-lg border p-3"><summary className="cursor-pointer break-words font-medium text-sm">{formatDate(r.confirmed_at)} {r.reference&&` · ${r.reference}`} · {r.lines.length} {t("receipt_history_lines")}</summary><div className="mt-3 space-y-2">
     {r.lines.map((l,i)=><div key={i} className="text-sm border-t pt-2 break-words"><p className="font-medium break-all">{name(l.ingredientId)}</p><p>{fmt(l.quantity)} {getUnitLabel(l.unit,language)} · {price(l.unitCost,r.currency)} / {getUnitLabel(l.unit,language)}</p>{l.supplierId&&<p className="text-xs text-muted-foreground break-all">{supplierNames.get(l.supplierId)??l.supplierId}</p>}<p className="text-xs">{t("receipt_summary_returned")}: {fmt(l.quantity-remainingReceiptQuantity(r,i,ret))} {getUnitLabel(l.unit,language)}</p></div>)}
     {ret.map(x=><div key={x.id} className="rounded bg-muted/40 p-2 text-sm"><p>{formatDate(x.confirmed_at)} · {t(`return_reason_${x.reason}`)}</p>{x.note&&<p className="break-words">{x.note}</p>}{x.lines.map(l=><p className="break-all text-xs" key={l.lineIndex}>{name(l.ingredientId)} · {fmt(l.quantity)} {getUnitLabel(l.unit,language)} · {price(l.unitCost,x.currency)}</p>)}</div>)}
     {!draft&&r.lines.some((_,i)=>remainingReceiptQuantity(r,i,ret)>0)&&(!r.stock_applied||inventory)&&<Button variant="outline" size="sm" disabled={busy} onClick={()=>void start(r)}>{t("return_confirm")}</Button>}
    </div></details>
   })}
   {!!history&&limit<history.receipts.length&&<Button variant="outline" onClick={()=>setLimit(n=>n+12)}>{t("receipt_history_more")}</Button>}
  </CardContent>}
 </Card>
}
