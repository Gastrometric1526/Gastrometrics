import type { ScannerLine } from "@/components/barcode/contextual-scanner"
import type { ScannerSellableRef } from "@/lib/barcode-sale-adapter"
import type { PosCarta, PosSellable } from "@/lib/pos-carta"
import { addOrderItem } from "@/lib/pos"
import { sellableKey } from "@/lib/pos-quick-picks"
import type { PosOrder } from "@/types/pos"

/** The same recipe can appear in several cartas at different prices. The exact
 * carta item key (not its underlying product ID) is the user-reviewed target. */
export function posScanRefs(cartas:readonly PosCarta[],soldOut:readonly string[],price:(n:number)=>string):ScannerSellableRef[]{
  return cartas.flatMap(c=>c.items.filter(s=>s.sourceType==="recipe").map(s=>({id:s.key,refId:s.refId,label:s.name,optionLabel:[c.name,s.category,price(s.price)].filter(Boolean).join(" · "),blocked:soldOut.includes(sellableKey(s))||!Number.isFinite(s.price)||s.price<0})))
}

/** All confirmed lines go into one immutable POS order revision. No checkout,
 * kitchen transition, sale or inventory write is done here. */
export function buildScannedPosOrder(order:PosOrder,lines:readonly ScannerLine[],cartas:readonly PosCarta[],refs:readonly ScannerSellableRef[],seat:number,id:()=>string,now=new Date()):PosOrder|null {
  if(order.status!=="open"||order.paidAt||!Number.isSafeInteger(seat)||seat<0||!lines.length||lines.length>500)return null
  const items=new Map(cartas.flatMap(c=>c.items).map(s=>[s.key,s] as const))
  const available=new Map(refs.map(r=>[r.id,r] as const))
  let next=order
  for(const l of lines){
    const s:PosSellable|undefined=items.get(l.candidate.id),r=available.get(l.candidate.id)
    if(!s||!r||r.blocked||s.sourceType!=="recipe"||r.refId!==s.refId||r.label!==l.candidate.label||r.optionLabel!==l.candidate.presentation||l.unitMode!=="base"||l.candidate.baseUnit!=="unidad"||l.quantity!==l.baseQuantity||!Number.isSafeInteger(l.baseQuantity)||l.baseQuantity<=0||l.baseQuantity>10000)return null
    next=addOrderItem(next,{id:id(),sourceType:s.sourceType,refId:s.refId,name:s.name,seat:seat===0?null:seat,quantity:l.baseQuantity,unitPrice:s.price,unitCost:s.cost,extras:[],note:null,status:"new",sentAt:null,readyAt:null},now)
  }
  return next
}
