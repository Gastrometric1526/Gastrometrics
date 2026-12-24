import type { Menu } from "@/lib/types/menus"
import type { Recipe } from "@/types/recipe"
import type { Station } from "@/lib/stations"

/** Operational service metadata, never a sale, payment, stock movement or fiscal document. */
export const SERVICE_MODES = ["restaurant", "catering", "private"] as const
export type LiveServiceMode = typeof SERVICE_MODES[number]
export const SERVICE_STATES = ["hold", "called", "fire", "ready", "sent", "delivered"] as const
export type LiveServiceState = typeof SERVICE_STATES[number]
export type LiveServiceRole = "orders" | "kitchen"
export const SERVICE_LIMITS = { covers: 200, tickets: 500, label: 80, notes: 800, dish: 160, course: 80, restriction: 240, station: 80 } as const
export interface ServiceEvent { state: LiveServiceState; at: string; by: string }
export interface ServiceTicketDraft {
  id: string; seat: number; quantity: number; course: number; courseLabel: string;
  dish: string; menuId: string | null; menuLabel: string; recipeId: string | null;
  station: string; restriction: string;
}
export interface ServiceTicket extends ServiceTicketDraft {
  state: LiveServiceState; events: ServiceEvent[];
  confirmedAt: string | null; confirmedBy: string | null;
}
export interface ServiceCardDraft { label: string; mode: LiveServiceMode; covers: number; date: string; notes: string; tickets: ServiceTicketDraft[] }
export interface LiveServiceCard {
  id: string; orderId: string | null; revision: number; updatedAt: string; archivedAt: string | null;
  label: string; mode: LiveServiceMode; covers: number; date: string; notes: string;
  arrivedAt: string | null; seatedAt: string | null; departedAt: string | null; tickets: ServiceTicket[];
}
export type ServiceCommand =
  | { action: "create"; draft: ServiceCardDraft; orderId: string | null }
  | { action: "edit"; draft: ServiceCardDraft }
  | { action: "advance"; ids: string[]; state: LiveServiceState }
  | { action: "confirm"; ids: string[] }
  | { action: "time"; field: "arrivedAt" | "seatedAt" | "departedAt" }
  | { action: "archive" }

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const str = (v: unknown, limit: number, blank = true): v is string => typeof v === "string" && v.length <= limit && (blank || !!v.trim())
const int = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max
const nullableRef = (v: unknown) => v === null || str(v, 120, false)
const isoDate = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v
const timestamp = (v: unknown) => v === null || (typeof v === "string" && Number.isFinite(Date.parse(v)))
export function validServiceTicket(v: unknown, covers: number): v is ServiceTicketDraft {
  if (!v || typeof v !== "object") return false
  const x = v as ServiceTicketDraft
  return typeof x.id === "string" && uuid.test(x.id) && int(x.seat, 0, covers) && int(x.quantity, 1, SERVICE_LIMITS.covers) && int(x.course, 1, 99)
    && str(x.courseLabel, SERVICE_LIMITS.course, false) && str(x.dish, SERVICE_LIMITS.dish, false) && nullableRef(x.menuId) && str(x.menuLabel,100) && nullableRef(x.recipeId)
    && str(x.station, SERVICE_LIMITS.station) && str(x.restriction, SERVICE_LIMITS.restriction)
}
export function validServiceDraft(d: ServiceCardDraft): boolean {
  return !!d && str(d.label, SERVICE_LIMITS.label, false) && SERVICE_MODES.includes(d.mode) && int(d.covers, 1, SERVICE_LIMITS.covers) && isoDate(d.date) && str(d.notes, SERVICE_LIMITS.notes)
    && Array.isArray(d.tickets) && d.tickets.length <= SERVICE_LIMITS.tickets && d.tickets.every(t => validServiceTicket(t, d.covers)) && new Set(d.tickets.map(t => t.id)).size === d.tickets.length
}
export function draftFromCard(card: LiveServiceCard): ServiceCardDraft {
  return { label: card.label, mode: card.mode, covers: card.covers, date: card.date, notes: card.notes,
    tickets: card.tickets.filter(t => t.state === "hold").map(({id,seat,quantity,course,courseLabel,dish,menuId,menuLabel,recipeId,station,restriction}) => ({id,seat,quantity,course,courseLabel,dish,menuId,menuLabel,recipeId,station,restriction})) }
}
export function ticketTransitionAllowed(ticket: ServiceTicket, target: LiveServiceState, roles: { orders: boolean; kitchen: boolean }): boolean {
  const state = ticket.state
  if (state === "hold" && target === "called") return roles.orders
  if (state === "called" && target === "hold") return roles.orders
  if (state === "called" && target === "fire") return roles.kitchen && (!ticket.restriction.trim() || !!ticket.confirmedAt)
  if (state === "fire" && target === "ready") return roles.kitchen
  if (state === "ready" && target === "sent") return roles.kitchen
  if (state === "sent" && target === "delivered") return roles.orders
  return false
}
export function nextServiceStates(ticket: ServiceTicket, roles: { orders: boolean; kitchen: boolean }): LiveServiceState[] {
  return SERVICE_STATES.filter(state => ticketTransitionAllowed(ticket, state, roles))
}
export function serviceTransitionCommand(tickets: readonly ServiceTicket[], target: LiveServiceState, roles: {orders: boolean; kitchen: boolean}): ServiceCommand | null {
  return tickets.length && tickets.every(t => ticketTransitionAllowed(t, target, roles)) ? {action:"advance", ids:tickets.map(t=>t.id), state:target} : null
}
export function canConfirmRestriction(ticket: ServiceTicket, roles: {kitchen: boolean}): boolean {
  return roles.kitchen && !!ticket.restriction.trim() && !ticket.confirmedAt && (ticket.state === "hold" || ticket.state === "called")
}
export function serviceCardSummary(card: LiveServiceCard) {
  const byState = Object.fromEntries(SERVICE_STATES.map(state => [state, 0])) as Record<LiveServiceState, number>
  for (const ticket of card.tickets) byState[ticket.state] += ticket.quantity
  return { byState, total: Object.values(byState).reduce((a,b)=>a+b,0), pendingReview:card.tickets.filter(t => !!t.restriction.trim() && !t.confirmedAt).length }
}

/** An unambiguous per-seat import. A choice course requires a selected item for
 * EACH seat. No estimated mix, no auto-allergen assurance, no price lookup. */
export type MenuChoiceMap = Record<string, string>
export function menuChoiceKey(seat: number, stepId: string): string { return `${seat}:${stepId}` }
export function menuChoiceGroups(menu: Menu): { stepId: string; label: string; options: { id: string; recipeId: string; label: string }[] }[] {
  return [...menu.steps].sort((a,b)=>a.order-b.order).flatMap(step => {
    const items = menu.items.filter(i=>i.enabled && i.stepId===step.id)
    return step.choice === "one" && items.length > 1 ? [{stepId:step.id,label:step.name,options:items.map(item => ({id:item.id,recipeId:item.recipeId,label:item.label||""}))}] : []
  })
}
export function menuTicketsForSeats(menu: Menu, recipes: readonly Pick<Recipe,"id"|"name"|"classification">[], stations: readonly Station[], seats: readonly number[], choices: MenuChoiceMap, restriction: string, idFactory:()=>string): ServiceTicketDraft[] {
  const byId = new Map(recipes.map(r=>[r.id,r]))
  const steps = [...menu.steps].sort((a,b)=>a.order-b.order)
  const rows: ServiceTicketDraft[]=[]
  if (!seats.length || new Set(seats).size !== seats.length || seats.some(n=>!int(n,1,SERVICE_LIMITS.covers))) throw new Error("invalid-seats")
  for (const seat of seats) {
    for (const [index,step] of steps.entries()) {
      let items=menu.items.filter(i=>i.enabled&&i.stepId===step.id)
      if (step.choice === "one" && items.length > 1) {
        const selected=choices[menuChoiceKey(seat,step.id)]
        if (!items.some(i=>i.id===selected)) throw new Error("choice-required")
        items=items.filter(i=>i.id===selected)
      }
      for (const item of items) {
        const recipe = byId.get(item.recipeId)
        const dish = item.label?.trim() || recipe?.name
        if (!dish || !recipe) throw new Error("missing-recipe")
        const station = stations.find(s=>s.classifications.includes(recipe.classification))?.name ?? ""
        rows.push({id:idFactory(), seat, quantity:1, course:index+1, courseLabel:step.name, dish,menuId:menu.id,menuLabel:menu.name,recipeId:item.recipeId,station,restriction})
      }
    }
  }
  if (!rows.length || rows.length > SERVICE_LIMITS.tickets || rows.some(t=>!validServiceTicket(t, Math.max(...seats)))) throw new Error("invalid-tickets")
  // Old menu items without a defined step must be repaired in Menús, not silently omitted.
  if (menu.items.some(i=>i.enabled&&!steps.some(s=>s.id===i.stepId))) throw new Error("menu-step-missing")
  return rows
}
export function stationTickets(cards: readonly LiveServiceCard[], station: string | null): {card:LiveServiceCard;ticket:ServiceTicket}[] {
  return cards.filter(c=>!c.archivedAt).flatMap(card=>card.tickets.filter(t=>t.state!=="hold"&&t.state!=="delivered"&&(station===null||t.station===station)).map(ticket=>({card,ticket})))
    .sort((a,b)=> (a.ticket.events[a.ticket.events.length-1]?.at||a.card.updatedAt).localeCompare(b.ticket.events[b.ticket.events.length-1]?.at||b.card.updatedAt)||a.ticket.course-b.ticket.course||a.ticket.seat-b.ticket.seat)
}

/** This projection crosses to the customer-facing display. Numeric progress only;
 * no identifiers, dish names, prices, guest or allergy notes, actor or order ID. */
export interface PublicServiceProgress { total: number; delivered: number; active: boolean }
export function publicServiceProgress(card: LiveServiceCard | null): PublicServiceProgress {
  if (!card || card.archivedAt || card.departedAt) return {total:0,delivered:0,active:false}
  const {byState,total}=serviceCardSummary(card)
  return {total,delivered:byState.delivered,active:true}
}
export function validPublicServiceProgress(v: unknown): v is PublicServiceProgress {
  if (!v || typeof v!=="object") return false
  const x=v as PublicServiceProgress
  return Object.keys(x).sort().join(",")==="active,delivered,total" && typeof x.active==="boolean" && int(x.total,0,SERVICE_LIMITS.tickets*SERVICE_LIMITS.covers) && int(x.delivered,0,x.total)
}
export function parseLiveServiceRow(row: unknown): LiveServiceCard {
  if (!row || typeof row!=="object") throw new Error("invalid-service-row")
  const r=row as {id:unknown;order_id:unknown;revision:unknown;updated_at:unknown;archived_at:unknown;data:unknown}
  if (typeof r.id!=="string"||!uuid.test(r.id)||!nullableRef(r.order_id)||!int(r.revision,1,2147483647)||!timestamp(r.updated_at)||!r.updated_at||!timestamp(r.archived_at)||!r.data||typeof r.data!=="object") throw new Error("invalid-service-row")
  const d=r.data as Omit<LiveServiceCard,"id"|"orderId"|"revision"|"updatedAt"|"archivedAt">
  if (!validServiceDraft(d) || !timestamp(d.arrivedAt)||!timestamp(d.seatedAt)||!timestamp(d.departedAt)||d.tickets.some(t=>!SERVICE_STATES.includes(t.state)||!timestamp(t.confirmedAt)||!(t.confirmedBy===null||typeof t.confirmedBy==="string")||!Array.isArray(t.events)||t.events.some(e=>!SERVICE_STATES.includes(e.state)||!timestamp(e.at)||!e.at||typeof e.by!=="string"))) throw new Error("invalid-service-data")
  return {...d,id:r.id,orderId:r.order_id as string|null,revision:r.revision,updatedAt:r.updated_at as string,archivedAt:r.archived_at as string|null}
}
