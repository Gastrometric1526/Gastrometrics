import { orderPurchaseValue,receiptSummary,receiptLines,returnCost } from "@/lib/purchase-receipt"
import type { PurchaseOrder } from "@/types/purchase-order"
import type { ConfirmedReceipt, ConfirmedReceiptReturn } from "@/lib/confirmed-receipt-report"

export type PurchaseValuation = {
  gross:number;returns:number;net:number;standaloneGross:number;standaloneCount:number;hasKnownGross:boolean;
  unknownLines:number;currencyMismatches:number;missingAttached:number;ledgerUnavailable:boolean;complete:boolean;
  /** Existing orders retained in this currency, including returns dated in period. */
  eligibleOrders:PurchaseOrder[];
  standaloneLines:{ingredientId:string;amount:number}[];
}
const rounded=(n:number)=>Math.round((n+Number.EPSILON)*100)/100
const validCurrency=(s:unknown):s is string=>typeof s==="string"&&/^[A-Z]{3}$/.test(s)
const validTax=(n:unknown):n is number=>typeof n==="number"&&Number.isFinite(n)&&n>=0&&n<=1

/** The sole financial purchase aggregation for confirmed scanned receipts.
 * Existing received PO/returns continue using their established tax rules.
 * Attached ledger records are verification only, never a second purchase.
 * Legacy orders with no recorded currency retain their historical behavior.
 * null receipts means the ledger was unavailable, not an empty ledger. */
export function financialPurchaseValuation({orders,receipts,receiptReturns,currency,inRange}:{
  orders:PurchaseOrder[];receipts?:readonly ConfirmedReceipt[]|null;receiptReturns?:readonly ConfirmedReceiptReturn[]|null;currency?:string;inRange:(date:string)=>boolean
}):PurchaseValuation {
  const out:PurchaseValuation={gross:0,returns:0,net:0,standaloneGross:0,standaloneCount:0,hasKnownGross:false,unknownLines:0,currencyMismatches:0,missingAttached:0,ledgerUnavailable:receipts===null||receiptReturns===null,complete:true,eligibleOrders:[],standaloneLines:[]}
  const allOrders=new Map(orders.map(o=>[o.id,o]))
  const byOrder=new Map<string,ConfirmedReceipt>(),seen=new Set<string>()
  for(const r of receipts??[]){
    if(seen.has(r.id))continue;seen.add(r.id)
    if(r.order_id===null)continue
    if(!r.order_id){if(inRange(r.confirmed_at))out.missingAttached++;continue}
    const order=allOrders.get(r.order_id)
    if(inRange(r.confirmed_at)&&(!order||order.status!=="received"||order.receiptOperationId!==r.id))out.missingAttached++
    if(byOrder.has(r.order_id)&&inRange(r.confirmed_at))out.missingAttached++
    byOrder.set(r.order_id,r)
  }
  for(const order of orders){
    const received=order.status==="received"&&inRange(order.receivedAt||order.date)
    const returns=(order.returns??[]).filter(r=>inRange(r.at))
    const attached=byOrder.get(order.id)
    const recorded=order.receiptCurrency??attached?.currency
    const conflict=!!order.receiptCurrency&&!!attached?.currency&&order.receiptCurrency!==attached.currency
    const involvesPeriod=received||returns.length>0
    if(recorded&&(!validCurrency(recorded)||!validCurrency(currency)||recorded!==currency)||conflict){
      if(involvesPeriod)out.currencyMismatches++
      continue
    }
    out.eligibleOrders.push(order)
    if(received){
      const summary=receiptSummary(order)
      if(order.receiptOperationId&&!validCurrency(recorded)&&receiptLines(order).some(l=>l.priceKnown&&l.receivedQuantity>0)){
        out.currencyMismatches++
        out.eligibleOrders.pop()
        continue
      }
      out.unknownLines+=summary.unknownPriceLineCount
      if(order.receiptOperationId&&receipts!==undefined&&receipts!==null&&!attached)out.missingAttached++
      if(!order.receipt||receiptLines(order).some(l=>l.priceKnown&&l.receivedQuantity>0))out.hasKnownGross=true
      out.gross+=orderPurchaseValue(order)
    }
    for(const r of returns){
      out.unknownLines+=r.lines.filter(l=>l.quantity>0&&l.priceKnown===false).length
      out.returns+=returnCost(order,r)
    }
  }
  const standaloneSeen=new Set<string>()
  for(const r of receipts??[]){
    if(r.order_id!==null||standaloneSeen.has(r.id)||!inRange(r.confirmed_at))continue
    standaloneSeen.add(r.id);out.standaloneCount++
    let operation=0,mismatch=false
    const lines=r.lines??[]
    for(const l of lines){
      if(!Number.isFinite(l.quantity)||l.quantity<0){out.unknownLines++;continue}
      if(l.quantity===0)continue
      if(typeof l.unitCost!=="number"||!Number.isFinite(l.unitCost)||l.unitCost<0){out.unknownLines++;continue}
      if(!validCurrency(r.currency)||!validCurrency(currency)||r.currency!==currency){mismatch=true;continue}
      if((r.tax_to_cost!=null&&!validTax(r.tax_to_cost))||(l.taxRate!=null&&!validTax(l.taxRate))){out.unknownLines++;continue}
      // Same rule as confirm_purchase_receipt 0071: only selected non-recoverable tax
      // share enters the inventory acquisition cost; missing share defaults to zero.
      const amount=l.quantity*l.unitCost*(1+(l.taxRate??0)*(r.tax_to_cost??0))
      if(!Number.isFinite(amount)){out.unknownLines++;continue}
      operation+=amount;out.hasKnownGross=true;out.standaloneLines.push({ingredientId:l.ingredientId,amount})
    }
    if(mismatch)out.currencyMismatches++
    out.standaloneGross+=rounded(operation)
  }
  const seenReturns=new Set<string>()
  for(const r of receiptReturns??[]){
    if(seenReturns.has(r.id)||!inRange(r.confirmed_at))continue
    seenReturns.add(r.id)
    if(r.order_id!==null){
      // Canonical attached PO returned amount already counted above; fail closed if missing.
      const o=allOrders.get(r.order_id)
      if(!o||o.receiptOperationId!==r.receipt_id||!(o.returns??[]).some(x=>x.id===r.id))out.missingAttached++
      continue
    }
    let amount=0,mismatch=false
    for(const l of r.lines??[]){
      if(!(Number.isFinite(l.quantity)&&l.quantity>0)||typeof l.landedUnitCost!=="number"||!Number.isFinite(l.landedUnitCost)||l.landedUnitCost<0){out.unknownLines++;continue}
      if(!validCurrency(r.currency)||!validCurrency(currency)||r.currency!==currency){mismatch=true;continue}
      const value=l.quantity*l.landedUnitCost
      if(!Number.isFinite(value)){out.unknownLines++;continue}
      amount+=value
      out.standaloneLines.push({ingredientId:l.ingredientId,amount:-value})
    }
    if(mismatch)out.currencyMismatches++
    out.returns+=rounded(amount)
  }
  out.standaloneGross=rounded(out.standaloneGross)
  out.gross=rounded(out.gross+out.standaloneGross)
  out.returns=rounded(out.returns)
  out.net=Math.max(0,out.gross-out.returns)
  out.complete=!out.ledgerUnavailable&&!out.unknownLines&&!out.currencyMismatches&&!out.missingAttached
  return out
}
