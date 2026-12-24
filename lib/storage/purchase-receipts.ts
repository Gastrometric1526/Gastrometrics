import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { refreshIngredientsAfterReplacement } from "@/lib/storage/ingredients"
import { refreshInventoryAfterReceipt } from "@/lib/storage/inventory"
import { refreshPurchaseOrdersAfterReceipt } from "@/lib/storage/purchase-orders"
import type { PurchaseOrder,PurchaseReturn } from "@/types/purchase-order"
export type ConfirmedReceiptLine = { ingredientId:string; unit:string; quantity:number; unitCost:number|null; supplierId?:string|null; orderLineKey?:string; taxRate?:number|null; presentationId?:string|null; packageQuantity?:number|null; packageContent?:number|null; packageUnit?:string|null }
export type ReceiptScope = { userId:string; businessId:string|null; epoch:string }
export type ReceiptConfirmation = {id:string;confirmedAt:string;stockApplied:boolean;replayed:boolean;stockRows?:number;unknownPriceLines?:number}
export type ReceiptCommitResult = {status:"confirmed";receipt:ReceiptConfirmation}|{status:"error"|"uncertain";reason:string}
const dbBusiness=(id:string|null)=>id==="main"?null:id
const authorized=async(userId:string)=>{const d=await getSupabaseBrowserClient().auth.getUser();return !d.error&&d.data.user?.id===userId}
type Rpc={rpc(name:string,args:Record<string,unknown>):PromiseLike<{data:unknown;error:{code?:string;message?:string}|null}>}
const rpc=()=>getSupabaseBrowserClient() as unknown as Rpc
export async function beginReceiptScope(userId:string,businessId:string|null):Promise<ReceiptScope>{
 if(!await authorized(userId))throw Error("receipt_session_changed")
 const {data,error}=await rpc().rpc("pos_workspace_epoch",{p_business:dbBusiness(businessId)})
 if(error||typeof data!=="string"||!await authorized(userId))throw Error("receipt_scope_unavailable")
 return {userId,businessId,epoch:data}
}
export async function confirmPurchaseReceipt(input:{scope:ReceiptScope;operationId:string;order?:PurchaseOrder|null;lines:readonly ConfirmedReceiptLine[];currency:string|null;applyStock:boolean;taxToCost?:number;reference?:string|null}):Promise<ReceiptCommitResult>{
 const {scope,operationId,order,lines,currency,applyStock,taxToCost,reference}=input
 if(!await authorized(scope.userId))return {status:"error",reason:"receipt_session_changed"}
 const {id:orderId,...data}=order??{id:null}
 let response:{data:unknown;error:{code?:string;message?:string}|null}
 try {response=await rpc().rpc("confirm_purchase_receipt",{p_id:operationId,p_business:dbBusiness(scope.businessId),p_epoch:scope.epoch,p_order_id:orderId,p_expected_order:order?data:null,p_lines:lines,p_currency:currency,p_apply_stock:applyStock,p_tax_to_cost:taxToCost??null,p_reference:reference?.trim()||null})}catch{return {status:"uncertain",reason:"receipt_network"}}
 if(response.error){
  const code=response.error.code??"",reason=response.error.message??"receipt_unavailable"
  return {status:["42501","22023","23505","40001","22P02","23514"].includes(code)?"error":"uncertain",reason:/^receipt_[a-z_]+$/.test(reason)?reason:"receipt_unavailable"}
 }
 const d=response.data as Partial<ReceiptConfirmation>|null
 if(!d||d.id!==operationId||typeof d.confirmedAt!=="string"||typeof d.stockApplied!=="boolean"||typeof d.replayed!=="boolean")return {status:"uncertain",reason:"receipt_unavailable"}
 if(await authorized(scope.userId)){
  // Authoritative commit already succeeded; a failed refresh must not cause another purchase.
  await Promise.allSettled([refreshPurchaseOrdersAfterReceipt(scope.businessId??"main"),...(d.stockApplied?[refreshInventoryAfterReceipt(scope.businessId),refreshIngredientsAfterReplacement(scope.businessId)]:[])])
  if(await authorized(scope.userId)&&typeof window!=="undefined")window.dispatchEvent(new Event("purchaseReceiptsUpdated"))
 }
 return {status:"confirmed",receipt:d as ReceiptConfirmation}
}

export type ReturnReceiptLine={lineIndex:number;quantity:number}
/** Use a caller-held operation UUID for retries; never fall back to a legacy write after an uncertain result. */
export async function returnPurchaseReceipt(input:{scope:ReceiptScope;operationId:string;receiptId:string;lines:readonly ReturnReceiptLine[];reason:PurchaseReturn["reason"];note?:string}):Promise<ReceiptCommitResult>{
 const {scope,operationId,receiptId,lines,reason,note}=input
 if(!await authorized(scope.userId))return {status:"error",reason:"receipt_session_changed"}
 let response:{data:unknown;error:{code?:string;message?:string}|null}
 try{response=await rpc().rpc("return_purchase_receipt",{p_id:operationId,p_receipt_id:receiptId,p_business:dbBusiness(scope.businessId),p_epoch:scope.epoch,p_lines:lines,p_reason:reason,p_note:note?.trim()||null})}catch{return {status:"uncertain",reason:"receipt_network"}}
 if(response.error){
  const code=response.error.code??"",reason=response.error.message??"receipt_unavailable"
  return {status:["42501","22023","23505","40001","22P02","23514"].includes(code)?"error":"uncertain",reason:/^receipt_[a-z_]+$/.test(reason)?reason:"receipt_unavailable"}
 }
 const d=response.data as Partial<ReceiptConfirmation>|null
 if(!d||d.id!==operationId||typeof d.confirmedAt!=="string"||typeof d.stockApplied!=="boolean"||typeof d.replayed!=="boolean")return {status:"uncertain",reason:"receipt_unavailable"}
 if(await authorized(scope.userId)){
  await Promise.allSettled([refreshPurchaseOrdersAfterReceipt(scope.businessId??"main"),...(d.stockApplied?[refreshInventoryAfterReceipt(scope.businessId),refreshIngredientsAfterReplacement(scope.businessId)]:[])])
  if(await authorized(scope.userId)&&typeof window!=="undefined")window.dispatchEvent(new Event("purchaseReceiptsUpdated"))
 }
 return {status:"confirmed",receipt:d as ReceiptConfirmation}
}
/** Existing PO return dialog gives keys, never use names, passed prices or local stock. */
export async function returnConfirmedPurchaseOrder(input:{scope:ReceiptScope;operationId:string;order:PurchaseOrder;ret:PurchaseReturn}):Promise<ReceiptCommitResult>{
 const {scope,operationId,order,ret}=input
 if(!order.receiptOperationId||!await authorized(scope.userId))return {status:"error",reason:"receipt_session_changed"}
 try{
  const c=getSupabaseBrowserClient() as unknown as {from(name:string):any}
  let q=c.from("purchase_receipt_operations").select("id,lines").eq("id",order.receiptOperationId).eq("order_id",order.id)
  q=dbBusiness(scope.businessId)===null?q.is("business_id",null).eq("owner_id",scope.userId):q.eq("business_id",scope.businessId)
  const {data,error}=await q.single()
  if(error||!data||data.id!==order.receiptOperationId||!Array.isArray(data.lines)||!await authorized(scope.userId))return {status:"error",reason:"receipt_order_changed"}
  const lines=ret.lines.map(l=>({lineIndex:data.lines.findIndex((source:ConfirmedReceiptLine)=>source.orderLineKey===l.key),quantity:l.quantity}))
  if(lines.some(l=>l.lineIndex<0)||new Set(lines.map(l=>l.lineIndex)).size!==lines.length)return {status:"error",reason:"receipt_return_line_invalid"}
  return returnPurchaseReceipt({scope,operationId,receiptId:order.receiptOperationId,lines,reason:ret.reason,note:ret.note})
 }catch{return {status:"uncertain",reason:"receipt_network"}}
}
