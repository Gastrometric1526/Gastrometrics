"use client"
import { useEffect, useMemo, useState } from "react"
import { ClipboardList, Monitor, Plus, RefreshCw, Printer, Check, ChevronRight, Clock, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useLanguage } from "@/contexts/language-context"
import type { TranslationKey } from "@/lib/i18n/translations"
import type { PosOrder } from "@/types/pos"
import type { Recipe } from "@/types/recipe"
import type { Menu } from "@/lib/types/menus"
import { toIsoDate } from "@/lib/date-format"
import { fetchStationsForReport } from "@/lib/storage/stations"
import type { Station } from "@/lib/stations"
import { canConfirmRestriction, draftFromCard, menuChoiceGroups, menuChoiceKey, menuTicketsForSeats, nextServiceStates, serviceCardSummary, serviceTransitionCommand, SERVICE_LIMITS, SERVICE_MODES, SERVICE_STATES, stationTickets, ticketTransitionAllowed, validServiceDraft, type LiveServiceCard, type LiveServiceMode, type LiveServiceState, type ServiceCardDraft, type ServiceCommand, type ServiceTicket, type ServiceTicketDraft } from "@/lib/live-service"
import { printableLiveCard } from "@/lib/live-service-print"
import type { ServiceCardDraft as PrintDraft } from "@/lib/service-card"
import { ServiceCardDialog } from "@/components/service-card-dialog"
import { useLiveService } from "./use-live-service"
import { usePublicServiceDisplay } from "./use-public-service-display"

const selectClass="h-10 w-full min-w-0 rounded-lg border border-input bg-card px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
const emptyDraft=():ServiceCardDraft=>({label:"",mode:"restaurant",covers:1,date:toIsoDate(new Date()),notes:"",tickets:[]})
const stateClass:Record<LiveServiceState,string>={hold:"bg-muted text-muted-foreground",called:"bg-info-soft text-info",fire:"bg-warning-soft text-warning",ready:"bg-success-soft text-success",sent:"bg-primary/10 text-primary",delivered:"bg-muted text-muted-foreground"}
const stateKey=(s:LiveServiceState):TranslationKey=>`live_service_state_${s}`
const modeKey=(s:LiveServiceMode):TranslationKey=>`live_service_mode_${s}`
const nextId=()=>crypto.randomUUID()
const manualTicket=():ServiceTicketDraft=>({id:nextId(),seat:1,quantity:1,course:1,courseLabel:"",dish:"",menuId:null,menuLabel:"",recipeId:null,station:"",restriction:""})

export function LiveServicePanel({userId,businessId,roles,orders,menus,recipes,canPrint,onOpenPosOrder}:{userId:string;businessId:string;roles:{orders:boolean;kitchen:boolean};orders:readonly PosOrder[];menus:readonly Menu[];recipes:readonly Recipe[];canPrint:boolean;onOpenPosOrder?:(id:string)=>void}) {
  const {t,language}=useLanguage()
  const {cards,loaded,saving,error,online,mutate,refresh}=useLiveService(userId,businessId)
  const [selectedId,setSelectedId]=useState<string|null>(null),[view,setView]=useState<"cards"|"station"|"pass">("cards")
  const [editing,setEditing]=useState<{id:string;revision:number|null;orderId:string|null;draft:ServiceCardDraft}|null>(null)
  const [localError,setLocalError]=useState<string|null>(null),[stations,setStations]=useState<Station[]>([]),[station,setStation]=useState<string|null>(null)
  const [print,setPrint]=useState<PrintDraft|null>(null),[printSeat,setPrintSeat]=useState<string>("all")
  const selected=cards.find(c=>c.id===selectedId)??null
  const display=usePublicServiceDisplay(online&&loaded&&!error?selected:null,language)
  const busy=saving||!online||!loaded||error==="denied"||error==="scope"||error==="missing"||error==="uncertain"||error==="conflict"||error==="load"
  const seatName=(n:number)=>n===0?t("live_service_shared"):t("pos_seat_n").replace("{n}",String(n))
  const stateName=(s:LiveServiceState)=>t(stateKey(s))
  useEffect(()=>{
    let alive=true
    // Fresh scoped station source: do not use the unscoped legacy station cache.
    void fetchStationsForReport(businessId).then(doc=>{if(alive)setStations(doc.stations)}).catch(()=>{})
    return()=>{alive=false}
  },[businessId])
  useEffect(()=>{if(error==="denied"||error==="scope"){setEditing(null);setPrint(null);setSelectedId(null);setStations([]);display.close()}},[error])
  const allStations=useMemo(()=>[...new Set([...stations.map(s=>s.name),...cards.flatMap(c=>c.tickets.map(x=>x.station)).filter(Boolean)])].sort(),[stations,cards])
  function create(){if(!roles.orders)return;setLocalError(null);setView("cards");setEditing({id:nextId(),revision:null,orderId:null,draft:emptyDraft()})}
  function edit(card:LiveServiceCard){if(!roles.orders)return;setLocalError(null);setView("cards");setEditing({id:card.id,revision:card.revision,orderId:card.orderId,draft:draftFromCard(card)})}
  function choose(card:LiveServiceCard){setSelectedId(card.id);setView("cards");setPrintSeat("all");setLocalError(null)}
  const stale=!!editing&&(editing.revision===null?cards.some(c=>c.id===editing.id):cards.find(c=>c.id===editing.id)?.revision!==editing.revision)
  const editCard=cards.find(c=>c.id===editing?.id)??null
  async function save(){
    if(!editing||busy||stale||!validServiceDraft(editing.draft))return
    const result=await mutate(editing.id,editing.revision,editing.revision===null?{action:"create",draft:editing.draft,orderId:editing.orderId}:{action:"edit",draft:editing.draft})
    if(result){setEditing(null);choose(result)} // failed/uncertain write leaves working draft intact
  }
  async function command(card:LiveServiceCard,cmd:ServiceCommand|null){if(!cmd||busy||editing)return;await mutate(card.id,card.revision,cmd)}
  function printCard(card:LiveServiceCard){
    if(!canPrint||busy)return
    const d=printableLiveCard(card,printSeat==="all"?null:Number(printSeat),{seat:seatName,state:s=>stateName(s as LiveServiceState),review:t("live_service_review"),confirmed:t("live_service_confirmed")})
    if(!d){setLocalError(t("live_service_print_limit"));return}setPrint(d)
  }
  const errorLabel=error?t((`live_service_error_${error}`) as TranslationKey):null
  const stationQueue=stationTickets(cards,view==="station"?station:null).filter(x=>view!=="pass"||x.ticket.state==="ready"||x.ticket.state==="sent")
  const selectedOrder=selected?.orderId?orders.find(o=>o.id===selected.orderId):null
  const selectedSummary=selected?serviceCardSummary(selected):null
  // Never leave an old account's unsaved restriction notes visible while the
  // authentication or server authority is changing.
  if(error==="denied"||error==="scope") return <div role="alert" className="space-y-2 rounded-lg border p-4 text-sm text-muted-foreground"><p>{t((`live_service_error_${error}`) as TranslationKey)}</p><Button variant="outline" disabled={!online} onClick={()=>void refresh()}>{t("live_service_refresh")}</Button></div>

  return <section className="space-y-4 min-w-0" data-testid="live-service-panel">
    <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0"><h2 className="text-lg font-bold">{t("live_service_title")}</h2><p className="text-sm text-muted-foreground max-w-3xl">{t("live_service_desc")}</p></div>
      <div className="flex flex-wrap gap-2 shrink-0">
        <Button size="sm" variant="outline" disabled={!online||saving} onClick={()=>void refresh()}><RefreshCw className="h-4 w-4"/>{t("live_service_refresh")}</Button>
        {roles.orders&&<Button size="sm" disabled={busy||!!editing} onClick={create}><Plus className="h-4 w-4"/>{t("live_service_new")}</Button>}
      </div>
    </header>
    {(!online||errorLabel||localError)&&<div className="rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm text-warning" role="alert">{!online?t("live_service_error_offline"):errorLabel||localError}{localError&&errorLabel&&<p>{localError}</p>}</div>}
    {!loaded&&!error&&<p role="status" className="py-10 text-center text-muted-foreground">{t("pos_loading")}</p>}
    {loaded&&<div className="flex flex-wrap gap-2" role="group" aria-label={t("live_service_view")}>
      {(["cards","station","pass"] as const).map(v=><Button key={v} size="sm" variant={view===v?"default":"outline"} aria-pressed={view===v} disabled={!!editing&&v!=="cards"} onClick={()=>setView(v)}>{t((`live_service_view_${v}`) as TranslationKey)}</Button>)}
    </div>}
    {editing&&<ServiceEditor key={editing.id+":"+(editing.revision??"new")} draft={editing.draft} orderId={editing.orderId} isNew={editing.revision===null} existing={editCard} orders={orders.filter(o=>!cards.some(c=>c.orderId===o.id))} menus={menus} recipes={recipes} stations={stations} disabled={busy} stale={stale} onDraft={draft=>setEditing(v=>v?{...v,draft}:v)} onOrder={orderId=>setEditing(v=>v?{...v,orderId}:v)} onSave={()=>void save()} onDiscard={()=>{setEditing(null);setLocalError(null)}} onReload={()=>{if(editCard)edit(editCard)}}/>}
    {!editing&&view==="cards"&&loaded&&<>
      {!cards.length?<Card><CardContent className="py-10 text-center text-muted-foreground">{t("live_service_empty")}</CardContent></Card>:<div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(card=>{const sum=serviceCardSummary(card);return <button key={card.id} type="button" className={`rounded-lg border bg-card p-3 text-left min-w-0 hover:border-primary ${selectedId===card.id?"border-primary ring-1 ring-primary":"border-border"}`} aria-pressed={selectedId===card.id} onClick={()=>choose(card)}><div className="flex items-start gap-2"><div className="min-w-0 flex-1"><p className="font-semibold break-words">{card.label}</p><p className="text-xs text-muted-foreground">{t(modeKey(card.mode))} · {card.covers} {t("service_card_pax")} · {card.date}</p></div><ChevronRight className="h-4 w-4 shrink-0"/></div><div className="mt-2 flex flex-wrap gap-2 text-xs"><span className="rounded bg-muted px-2 py-1">{sum.byState.delivered}/{sum.total} {t("live_service_state_delivered")}</span>{sum.pendingReview>0&&<span className="rounded bg-warning-soft text-warning px-2 py-1">{sum.pendingReview} · {t("live_service_review")}</span>}</div></button>})}
      </div>}
      {selected&&selectedSummary&&<Card data-testid="live-service-card"><CardContent className="p-3 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div className="min-w-0"><h3 className="text-xl font-bold break-words">{selected.label}</h3><p className="text-sm text-muted-foreground">{t(modeKey(selected.mode))} · {selected.covers} {t("service_card_pax")} · {selected.date}</p></div><div className="flex flex-wrap gap-2 shrink-0">
          {roles.orders&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>edit(selected)}>{t("live_service_edit")}</Button>}
          {display.available&&<Button size="sm" variant="outline" disabled={busy&&!display.active} onClick={display.active?display.close:display.open}><Monitor className="h-4 w-4"/>{t(display.active?"live_service_display_close":"live_service_display_open")}</Button>}
        </div></div>
        {selected.orderId&&<div className="rounded-lg border border-border p-3 text-sm flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"><span>{t(selectedOrder?.paidAt?"live_service_pos_paid":selectedOrder?"live_service_pos_active":"live_service_pos_unknown")}</span>{selectedOrder&&onOpenPosOrder&&<Button size="sm" variant="outline" onClick={()=>onOpenPosOrder(selectedOrder.id)}>{t("live_service_pos_open")}</Button>}</div>}
        {selected.notes&&<p className="text-sm whitespace-pre-wrap break-words">{selected.notes}</p>}
        <p className="text-xs text-muted-foreground">{t("live_service_no_payment")}</p>
        <div className="grid gap-2 sm:grid-cols-3">
          {(["arrivedAt","seatedAt","departedAt"] as const).map(field=>{const value=selected[field],allowed=roles.orders&&!busy&&!value&&(field==="arrivedAt"||!!selected.arrivedAt)&&(field!=="seatedAt"||!selected.departedAt);return <div key={field} data-testid={`live-service-time-${field}`} className="rounded-lg border border-border p-2 flex items-center justify-between gap-2"><span className="text-sm min-w-0">{t((`live_service_time_${field}`) as TranslationKey)} {value&&<span className="block text-xs tabular-nums text-muted-foreground">{new Date(value).toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit"})}</span>}</span>{!value&&roles.orders&&<Button size="sm" variant="outline" disabled={!allowed} onClick={()=>void command(selected,{action:"time",field})}><Clock className="h-4 w-4"/>{t("live_service_mark")}</Button>}</div>})}
        </div>
        {selected.departedAt&&selectedSummary.byState.delivered<selectedSummary.total&&<p className="text-sm text-warning">{t("live_service_departure_pending")}</p>}
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">{SERVICE_STATES.map(s=><div key={s} className="rounded-lg border border-border p-2 min-w-0"><span className="text-xs text-muted-foreground break-words">{stateName(s)}</span><strong className="block text-lg tabular-nums">{selectedSummary.byState[s]}</strong></div>)}</div>
        <p className="text-xs text-muted-foreground">{t("live_service_allergy_help")}</p>
        <CardTickets card={selected} roles={roles} busy={busy} onCommand={cmd=>void command(selected,cmd)} />
        <div className="flex flex-wrap items-end gap-2">
          {canPrint&&<><label className="min-w-0 flex-1 sm:flex-none text-xs text-muted-foreground">{t("live_service_print_seat")}<select aria-label={t("live_service_print_seat")} className={selectClass} value={printSeat} onChange={e=>setPrintSeat(e.target.value)}><option value="all">{t("live_service_all_seats")}</option>{[...new Set(selected.tickets.map(t=>t.seat))].sort((a,b)=>a-b).map(n=><option key={n} value={n}>{seatName(n)}</option>)}</select></label><Button size="sm" variant="outline" disabled={busy} onClick={()=>printCard(selected)}><Printer className="h-4 w-4"/>{t("live_service_print")}</Button></>}
          {roles.orders&&selected.departedAt&&selected.tickets.every(x=>x.state==="delivered")&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>void command(selected,{action:"archive"})}>{t("live_service_archive")}</Button>}
        </div>
        <p className="text-xs text-muted-foreground">{t("live_service_print_help")}</p>{display.active&&<p className="text-xs text-muted-foreground">{t("live_service_display_help")}</p>}
      </CardContent></Card>}
    </>}
    {!editing&&view!=="cards"&&loaded&&<div className="space-y-3">
      {view==="station"&&<label className="text-sm font-medium max-w-sm block">{t("live_service_station")}<select aria-label={t("live_service_station")} className={selectClass} value={station===null?"__all__":station} onChange={e=>setStation(e.target.value==="__all__"?null:e.target.value)}><option value="__all__">{t("live_service_all_stations")}</option><option value="">{t("live_service_unassigned")}</option>{allStations.map(x=><option key={x} value={x}>{x}</option>)}</select></label>}
      {!stationQueue.length&&<p className="py-8 text-center text-muted-foreground">{t("live_service_queue_empty")}</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{stationQueue.map(({card,ticket})=><Card key={card.id+":"+ticket.id}><CardContent className="p-3 space-y-2"><div className="text-xs font-semibold text-muted-foreground break-words">{card.label} · {seatName(ticket.seat)}</div><TicketInfo ticket={ticket}/><TicketActions ticket={ticket} roles={roles} busy={busy} onCommand={cmd=>void command(card,cmd)}/></CardContent></Card>)}</div>
    </div>}
    {print&&canPrint&&<ServiceCardDialog key={selectedId+":print"} businessId={businessId} userId={userId} entry="salon" initialDraft={print} menus={menus} recipes={recipes} onClose={()=>setPrint(null)}/>}
  </section>
}

function TicketInfo({ticket}:{ticket:ServiceTicket}){
  const {t}=useLanguage()
  return <div className="min-w-0" data-testid="live-service-ticket"><div className="flex flex-wrap gap-2 items-start"><h4 className="font-semibold break-words min-w-0 flex-1">{ticket.quantity} × {ticket.dish}</h4><span className={`px-2 py-1 rounded text-xs font-medium ${stateClass[ticket.state]}`}>{t(stateKey(ticket.state))}</span></div><p className="text-xs text-muted-foreground break-words">{ticket.course}. {ticket.courseLabel} · {ticket.station||t("live_service_unassigned")}{ticket.menuLabel&&` · ${ticket.menuLabel}`}</p>{ticket.restriction&&<p className={`mt-1 text-sm font-semibold break-words ${ticket.confirmedAt?"text-success":"text-warning"}`}>{ticket.confirmedAt?t("live_service_confirmed"):t("live_service_review")}: {ticket.restriction}{ticket.confirmedAt&&<span className="block text-xs font-normal">{new Date(ticket.confirmedAt).toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit"})}</span>}</p>}{ticket.events.length>0&&<span className="text-xs text-muted-foreground tabular-nums">{new Date(ticket.events[ticket.events.length-1].at).toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit"})}</span>}</div>
}
function TicketActions({ticket,roles,busy,onCommand}:{ticket:ServiceTicket;roles:{orders:boolean;kitchen:boolean};busy:boolean;onCommand:(cmd:ServiceCommand)=>void}){
  const {t}=useLanguage()
  return <div className="flex flex-wrap gap-2">{canConfirmRestriction(ticket,roles)&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>onCommand({action:"confirm",ids:[ticket.id]})}><Check className="h-4 w-4"/>{t("live_service_confirm")}</Button>}{nextServiceStates(ticket,roles).map(s=><Button key={s} size="sm" variant={s==="hold"?"outline":"default"} disabled={busy} onClick={()=>onCommand({action:"advance",ids:[ticket.id],state:s})}>{t(stateKey(s))}</Button>)}</div>
}
function CardTickets({card,roles,busy,onCommand}:{card:LiveServiceCard;roles:{orders:boolean;kitchen:boolean};busy:boolean;onCommand:(cmd:ServiceCommand|null)=>void}){
  const {t}=useLanguage(),[course,setCourse]=useState("all"),[seat,setSeat]=useState("all")
  const tickets=card.tickets.filter(x=>(course==="all"||x.course===Number(course))&&(seat==="all"||x.seat===Number(seat))).sort((a,b)=>a.course-b.course||a.seat-b.seat)
  return <div className="space-y-2"><div className="grid grid-cols-2 gap-2"><label className="min-w-0 text-xs text-muted-foreground">{t("live_service_course")}<select aria-label={t("live_service_course")} className={selectClass} value={course} onChange={e=>setCourse(e.target.value)}><option value="all">{t("live_service_all_courses")}</option>{[...new Set(card.tickets.map(x=>x.course))].sort((a,b)=>a-b).map(n=><option key={n} value={n}>{n}</option>)}</select></label><label className="min-w-0 text-xs text-muted-foreground">{t("live_service_seat")}<select aria-label={t("live_service_seat")} className={selectClass} value={seat} onChange={e=>setSeat(e.target.value)}><option value="all">{t("live_service_all_seats")}</option>{[...new Set(card.tickets.map(x=>x.seat))].sort((a,b)=>a-b).map(n=><option key={n} value={n}>{n===0?t("live_service_shared"):n}</option>)}</select></label></div>
    <div className="flex gap-2 flex-wrap">{SERVICE_STATES.filter(s=>tickets.some(x=>ticketTransitionAllowed(x,s,roles))).map(s=>{const eligible=tickets.filter(x=>ticketTransitionAllowed(x,s,roles));return <Button size="sm" key={s} variant="outline" disabled={busy} onClick={()=>onCommand(serviceTransitionCommand(eligible,s,roles))}>{t(stateKey(s))} · {eligible.length}</Button>})}</div>
    {!tickets.length&&<p className="text-sm text-muted-foreground py-3">{t("live_service_queue_empty")}</p>}
    <div className="divide-y divide-border">{tickets.map(ticket=><div key={ticket.id} className="py-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between min-w-0"><div className="min-w-0 flex-1"><p className="text-xs font-semibold text-muted-foreground">{ticket.seat===0?t("live_service_shared"):t("pos_seat_n").replace("{n}",String(ticket.seat))}</p><TicketInfo ticket={ticket}/></div><TicketActions ticket={ticket} roles={roles} busy={busy} onCommand={onCommand}/></div>)}</div>
  </div>
}

function ServiceEditor({draft,orderId,isNew,existing,orders,menus,recipes,stations,disabled,stale,onDraft,onOrder,onSave,onDiscard,onReload}:{draft:ServiceCardDraft;orderId:string|null;isNew:boolean;existing:LiveServiceCard|null;orders:readonly PosOrder[];menus:readonly Menu[];recipes:readonly Recipe[];stations:readonly Station[];disabled:boolean;stale:boolean;onDraft:(d:ServiceCardDraft)=>void;onOrder:(id:string|null)=>void;onSave:()=>void;onDiscard:()=>void;onReload:()=>void}){
  const {t}=useLanguage()
  const [seatFilter,setSeatFilter]=useState("all"),[menuId,setMenuId]=useState(""),[menuSeat,setMenuSeat]=useState("all"),[choices,setChoices]=useState<Record<string,string>>({}),[restriction,setRestriction]=useState(""),[replace,setReplace]=useState(false),[manual,setManual]=useState<ServiceTicketDraft|null>(null),[menuError,setMenuError]=useState<string|null>(null)
  const menu=menus.find(m=>m.id===menuId),groups=menu?menuChoiceGroups(menu):[]
  const patch=<K extends keyof ServiceCardDraft>(key:K,value:ServiceCardDraft[K])=>onDraft({...draft,[key]:value})
  const changeTicket=(id:string,delta:Partial<ServiceTicketDraft>)=>patch("tickets",draft.tickets.map(x=>x.id===id?{...x,...delta}:x))
  const historic=new Set(existing?.tickets.filter(t=>t.events.length>1).map(t=>t.id)??[])
  const progressed=existing?.tickets.filter(t=>t.state!=="hold")??[]
  const seatName=(n:number)=>n===0?t("live_service_shared"):t("pos_seat_n").replace("{n}",String(n))
  const count=Number.isInteger(draft.covers)&&draft.covers>=1&&draft.covers<=SERVICE_LIMITS.covers?draft.covers:0
  const seats=Array.from({length:count},(_,i)=>i+1)
  function pickOrder(id:string){const order=orders.find(o=>o.id===id);onOrder(order?.id??null);if(order)onDraft({...draft,label:order.tableLabel.slice(0,SERVICE_LIMITS.label),covers:Math.max(1,Math.min(SERVICE_LIMITS.covers,order.guests||draft.covers||1))})}
  function importMenu(){
    if(!menu||!count)return
    const selectedSeats=menuSeat==="all"?seats:[Number(menuSeat)]
    if(selectedSeats.some(s=>!seats.includes(s))){setMenuError(t("live_service_menu_error"));return}
    if(progressed.some(x=>selectedSeats.includes(x.seat))){setMenuError(t("live_service_menu_progressed"));return}
    const replaced=draft.tickets.filter(x=>selectedSeats.includes(x.seat))
    if(replaced.length&&(!replace||replaced.some(x=>historic.has(x.id)))){setMenuError(t("live_service_menu_existing"));return}
    const map:Record<string,string>={};for(const seat of selectedSeats)for(const step of groups)map[menuChoiceKey(seat,step.stepId)]=choices[step.stepId]||""
    try{const next=menuTicketsForSeats(menu,recipes,stations,selectedSeats,map,restriction,nextId);const retained=draft.tickets.filter(x=>!selectedSeats.includes(x.seat));if(retained.length+next.length+progressed.length>SERVICE_LIMITS.tickets)throw new Error("limit");patch("tickets",[...retained,...next]);setMenuError(null);setReplace(false)}catch{setMenuError(t("live_service_menu_error"))}
  }
  const visible=draft.tickets.filter(x=>seatFilter==="all"||x.seat===Number(seatFilter)).sort((a,b)=>a.seat-b.seat||a.course-b.course)
  const total=draft.tickets.length+progressed.length
  const valid=validServiceDraft(draft)&&total<=SERVICE_LIMITS.tickets&&progressed.every(x=>x.seat<=draft.covers)
  return <Card data-testid="live-service-editor" className="min-w-0"><CardContent className="p-3 sm:p-5 space-y-4">
    <h3 className="font-bold text-base">{t(isNew?"live_service_new":"live_service_edit")}</h3>
    {stale&&<div role="alert" className="rounded border p-3 text-warning text-sm">{t("live_service_changed")}<Button size="sm" variant="outline" className="mt-2 block" onClick={onReload}>{t("live_service_reload_discard")}</Button></div>}
    <fieldset disabled={disabled||stale} className="space-y-4 min-w-0">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 min-w-0">
        {isNew&&<label className="min-w-0 space-y-1 text-sm font-medium sm:col-span-2">{t("live_service_link_order")}<select aria-label={t("live_service_link_order")} className={selectClass} value={orderId||""} onChange={e=>pickOrder(e.target.value)}><option value="">{t("live_service_standalone")}</option>{orders.filter(o=>!o.paidAt).map(o=><option key={o.id} value={o.id}>{o.tableLabel}</option>)}</select></label>}
        <label className="min-w-0 space-y-1 text-sm font-medium sm:col-span-2">{t("live_service_label")}<Input value={draft.label} maxLength={SERVICE_LIMITS.label} onChange={e=>patch("label",e.target.value)}/></label>
        <label className="min-w-0 space-y-1 text-sm font-medium">{t("live_service_mode")}<select aria-label={t("live_service_mode")} className={selectClass} value={draft.mode} onChange={e=>patch("mode",e.target.value as LiveServiceMode)}>{SERVICE_MODES.map(m=><option key={m} value={m}>{t(modeKey(m))}</option>)}</select></label>
        <label className="min-w-0 space-y-1 text-sm font-medium">{t("service_card_pax")}<Input type="number" min="1" max={SERVICE_LIMITS.covers} value={Number.isFinite(draft.covers)?draft.covers:""} onChange={e=>patch("covers",e.target.valueAsNumber)}/></label>
        <label className="min-w-0 space-y-1 text-sm font-medium">{t("service_card_date")}<Input type="date" value={draft.date} onChange={e=>patch("date",e.target.value)}/></label>
        <label className="min-w-0 space-y-1 text-sm font-medium sm:col-span-2">{t("service_card_notes")}<Input value={draft.notes} maxLength={SERVICE_LIMITS.notes} onChange={e=>patch("notes",e.target.value)}/></label>
      </div>
      <div className="border-t pt-3 space-y-2"><h4 className="font-semibold text-sm">{t("live_service_import_menu")}</h4><p className="text-xs text-muted-foreground">{t("live_service_import_hint")}</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 min-w-0"><label className="min-w-0 text-xs text-muted-foreground">{t("service_card_menu")}<select aria-label={t("service_card_menu")} className={selectClass} value={menuId} onChange={e=>{setMenuId(e.target.value);setChoices({});setMenuError(null)}}><option value="">{t("live_service_choose_menu")}</option>{menus.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
        <label className="min-w-0 text-xs text-muted-foreground">{t("live_service_seat")}<select aria-label={t("live_service_seat")} className={selectClass} value={menuSeat} onChange={e=>setMenuSeat(e.target.value)}><option value="all">{t("live_service_all_seats")}</option>{seats.map(n=><option key={n} value={n}>{seatName(n)}</option>)}</select></label></div>
        {groups.length>0&&<div className="space-y-2"><p className="text-xs font-medium">{t("live_service_options_hint")}</p>{groups.map(group=><label key={group.stepId} className="text-xs text-muted-foreground block">{group.label}<select aria-label={group.label} className={selectClass} value={choices[group.stepId]||""} onChange={e=>setChoices(prev=>({...prev,[group.stepId]:e.target.value}))}><option value="">{t("live_service_choose_option")}</option>{group.options.map(option=><option key={option.id} value={option.id}>{option.label||recipes.find(r=>r.id===option.recipeId)?.name||option.recipeId}</option>)}</select></label>)}</div>}
        <label className="block text-xs text-muted-foreground">{t("live_service_restriction")}<Input value={restriction} maxLength={SERVICE_LIMITS.restriction} onChange={e=>setRestriction(e.target.value)}/></label>
        <div className="flex flex-wrap gap-2 items-center"><label className="flex gap-2 items-center text-xs"><input type="checkbox" checked={replace} onChange={e=>setReplace(e.target.checked)}/>{t("live_service_replace_held")}</label><Button size="sm" variant="outline" type="button" disabled={!menu||!count} onClick={importMenu}><Plus className="h-4 w-4"/>{t("live_service_apply_menu")}</Button></div>
        {menuError&&<p role="alert" className="text-sm text-warning">{menuError}</p>}
      </div>
      <div className="border-t pt-3 space-y-2"><div className="flex flex-wrap justify-between gap-2"><h4 className="font-semibold text-sm">{t("live_service_planned")} · {draft.tickets.length}{progressed.length>0&&` + ${progressed.length} ${t("live_service_progressed")}`}</h4><Button size="sm" variant="outline" disabled={!!manual||total>=SERVICE_LIMITS.tickets||!count} onClick={()=>setManual(manualTicket())}><Plus className="h-4 w-4"/>{t("live_service_add_manual")}</Button></div>
        {manual&&<div className="rounded-lg border border-border p-3 space-y-2"><TicketFields ticket={manual} seats={seats} stations={stations} onChange={delta=>setManual(v=>v?{...v,...delta}:null)}/><div className="flex gap-2"><Button size="sm" disabled={!validServiceDraft({...draft,tickets:[manual]})} onClick={()=>{patch("tickets",[...draft.tickets,manual]);setManual(null)}}>{t("live_service_add_manual")}</Button><Button size="sm" variant="outline" onClick={()=>setManual(null)}>{t("common_cancel")}</Button></div></div>}
        {draft.tickets.length>0&&<label className="min-w-0 text-xs text-muted-foreground block max-w-xs">{t("live_service_seat")}<select aria-label={t("live_service_seat")} className={selectClass} value={seatFilter} onChange={e=>setSeatFilter(e.target.value)}><option value="all">{t("live_service_all_seats")}</option>{[...new Set(draft.tickets.map(x=>x.seat))].sort((a,b)=>a-b).map(n=><option value={n} key={n}>{seatName(n)}</option>)}</select></label>}
        <div className="space-y-2">{visible.map(ticket=><details key={ticket.id} className="rounded-lg border border-border p-2"><summary className="cursor-pointer text-sm font-medium break-words">{seatName(ticket.seat)} · {ticket.course}. {ticket.dish}{ticket.menuLabel&&` · ${ticket.menuLabel}`} {ticket.restriction&&<span className="text-xs text-warning">· {t("live_service_review")}</span>}</summary><div className="pt-3 space-y-2"><TicketFields ticket={ticket} seats={seats} stations={stations} onChange={delta=>changeTicket(ticket.id,delta)}/><Button size="sm" variant="ghost" disabled={historic.has(ticket.id)} onClick={()=>patch("tickets",draft.tickets.filter(x=>x.id!==ticket.id))}><Trash2 className="h-4 w-4"/>{t("live_service_remove")}</Button></div></details>)}</div>
      </div>
      <p className="text-xs text-muted-foreground">{t("live_service_allergy_help")}</p>
    </fieldset>
    <div className="flex flex-wrap gap-2"><Button disabled={disabled||stale||!valid||!!manual} onClick={onSave}>{t("live_service_save")}</Button><Button variant="outline" onClick={onDiscard}>{t("live_service_discard")}</Button></div>
  </CardContent></Card>
}
function TicketFields({ticket,seats,stations,onChange}:{ticket:ServiceTicketDraft;seats:number[];stations:readonly Station[];onChange:(d:Partial<ServiceTicketDraft>)=>void}){
  const {t}=useLanguage();const stationNames=[...new Set([...stations.map(s=>s.name),ticket.station].filter(Boolean))]
  return <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 min-w-0">
    <label className="min-w-0 text-xs text-muted-foreground">{t("live_service_seat")}<select aria-label={t("live_service_seat")} value={ticket.seat} className={selectClass} onChange={e=>onChange({seat:Number(e.target.value)})}><option value={0}>{t("live_service_shared")}</option>{seats.map(n=><option key={n} value={n}>{n}</option>)}</select></label>
    <label className="min-w-0 text-xs text-muted-foreground">{t("live_service_course")}<Input type="number" min={1} max={99} value={Number.isFinite(ticket.course)?ticket.course:""} onChange={e=>onChange({course:e.target.valueAsNumber})}/></label>
    <label className="min-w-0 text-xs text-muted-foreground col-span-2">{t("live_service_course_name")}<Input value={ticket.courseLabel} maxLength={SERVICE_LIMITS.course} onChange={e=>onChange({courseLabel:e.target.value})}/></label>
    <label className="min-w-0 text-xs text-muted-foreground col-span-2">{t("service_card_dish")}<Input value={ticket.dish} maxLength={SERVICE_LIMITS.dish} onChange={e=>onChange({dish:e.target.value,recipeId:null})}/></label>
    <label className="min-w-0 text-xs text-muted-foreground">{t("service_card_quantity_short")}<Input type="number" min={1} max={200} value={Number.isFinite(ticket.quantity)?ticket.quantity:""} onChange={e=>onChange({quantity:e.target.valueAsNumber})}/></label>
    <label className="min-w-0 text-xs text-muted-foreground">{t("live_service_station")}<select aria-label={t("live_service_station")} className={selectClass} value={ticket.station} onChange={e=>onChange({station:e.target.value})}><option value="">{t("live_service_unassigned")}</option>{stationNames.map(s=><option value={s} key={s}>{s}</option>)}</select></label>
    <label className="min-w-0 text-xs text-muted-foreground col-span-2 sm:col-span-4">{t("live_service_restriction")}<Input value={ticket.restriction} maxLength={SERVICE_LIMITS.restriction} onChange={e=>onChange({restriction:e.target.value})}/></label>
  </div>
}
