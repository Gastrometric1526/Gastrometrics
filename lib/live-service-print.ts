import { createServiceCardDraft, SERVICE_CARD_LIMITS, type ServiceCardDraft } from "@/lib/service-card"
import type { LiveServiceCard } from "@/lib/live-service"

/** Opens the already approved A6/A5/A4 service-card template. No new layout,
 * no silent loss of restrictions; choose a seat if the full card will not fit. */
export function printableLiveCard(card: LiveServiceCard, seat: number | null, labels: { seat: (n:number)=>string; state:(s:string)=>string; review:string; confirmed:string }): ServiceCardDraft | null {
  const tickets=card.tickets.filter(t=>seat===null||t.seat===seat).sort((a,b)=>a.course-b.course||a.seat-b.seat)
  if (!tickets.length||tickets.length>SERVICE_CARD_LIMITS.rows) return null
  const localTime=(iso:string|null|undefined)=>iso?new Date(iso).toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit",hour12:false}):""
  const rows=tickets.map(t=>({id:t.id,label:[labels.seat(t.seat),t.menuLabel,t.courseLabel,t.dish,labels.state(t.state),t.station,t.restriction?`${t.confirmedAt?labels.confirmed:labels.review}: ${t.restriction}`:""].filter(Boolean).join(" · "),quantity:String(t.quantity),quantityFromPax:false,choice:false,called:t.state!=="hold",sent:t.state==="sent"||t.state==="delivered",dispatchTime:localTime(t.events.find(e=>e.state==="sent")?.at)}))
  if(rows.some(row=>row.label.length>SERVICE_CARD_LIMITS.row)||card.label.length>SERVICE_CARD_LIMITS.table||card.notes.length>SERVICE_CARD_LIMITS.notes) return null
  return {...createServiceCardDraft(null,[],"es",card.date),template:card.mode,tableOrEvent:card.label,pax:seat===null?String(card.covers):"1",date:card.date,serviceName:"",arrival:localTime(card.arrivedAt),seated:localTime(card.seatedAt),exit:localTime(card.departedAt),notes:card.notes,rows}
}
