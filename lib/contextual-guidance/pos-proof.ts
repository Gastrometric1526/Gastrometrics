import type {SalesImport} from "@/types/sales-import"
import {localDayOf} from "@/lib/date-format"
/** The application writes pos:true when a ticket is persisted from POS.
 * Require explicit prior-day period and positive linked revenue. Never infer
 * from a POS route, an open ticket or an imported spreadsheet. */
export function priorPosFacts(sales:readonly SalesImport[],today:string):{count:number;paid:boolean;kitchenUsed:boolean} {
 const ids=new Set<string>()
 let paid=false,kitchenUsed=false
 for(const imp of sales){
  if(imp.source!=="manual"||!imp.periodEnd||!Number.isFinite(Date.parse(imp.periodEnd))||localDayOf(imp.periodEnd)>=today)continue
  const lines=new Set((imp.lines??[]).filter(l=>l.ticketId&&l.quantity>0&&l.revenue>0).map(l=>l.ticketId))
  for(const t of imp.tickets??[]){
   if(t.pos!==true||!/^pos-.+-\d+$/.test(t.id)||!lines.has(t.id))continue
   ids.add(t.id)
   const payments=t.payments??[]
   if(payments.length?payments.some(p=>p.method!=="credit"&&p.amount>0)&&!payments.some(p=>p.method==="credit"&&p.amount>0):!!t.payment)paid=true
   if(Number.isFinite(t.kitchenMinutes)&&t.kitchenMinutes!>=0)kitchenUsed=true
  }
 }
 return {count:ids.size,paid,kitchenUsed}
}
export const posQuietGuides=new Set(["salon-05","salon-06","salon-12","salon-15"])
