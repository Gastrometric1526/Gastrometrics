import { SERVICE_MODES, SERVICE_STATES, type LiveServiceMode, type LiveServiceState } from "@/lib/live-service"
import type { TranslationKey } from "@/lib/i18n/translations"
import { formatDate } from "@/lib/date-format"

export const TIMING_METRICS = ["first", "prep", "pass", "readyDelivered", "transfer", "courses", "duration"] as const
export type TimingMetric = typeof TIMING_METRICS[number]
export const TICKET_METRICS = ["prep", "pass", "readyDelivered", "transfer"] as const
export type TicketMetric = typeof TICKET_METRICS[number]
export type TimingStats = { count: number; mean: number | null; median: number | null; p90: number | null; outliers: number | null }
export type TimingTicket = {
  id: string; seat: number; course: number; dish: string; recipeId: string | null;
  menuId: string | null; menuLabel: string; station: string; state: LiveServiceState;
  events: { state: LiveServiceState; at: unknown }[] | null;
}
export type TimingCard = {
  id: string; date: string; mode: LiveServiceMode; arrivedAt: unknown; seatedAt: unknown; departedAt: unknown;
  tickets: TimingTicket[];
}
export type TimingRange = { from: string; to: string }
export type TimingFilters = { mode?: LiveServiceMode; context?: string; dish?: string; station?: string }
export type TimingBreakdown = { key: string; label: string; stats: Record<TicketMetric, TimingStats> }
export type TimingWeek = { date: string; prep: TimingStats; pass: TimingStats; fired: number }
export type TimingReportGroup = {
  key: string; mode: LiveServiceMode; menuNames: string[]; unspecified: boolean; cardCount: number;
  stats: Record<TimingMetric, TimingStats>; dishes: TimingBreakdown[]; stations: TimingBreakdown[];
  weeks: TimingWeek[]; days: { date: string; fired: number }[]; hours: { hour: number; fired: number }[];
}
export type TimingOption = { key: string; label: string }
export const timingMetricLabel = (metric: TimingMetric): TranslationKey => `service_timing_${metric}` as TranslationKey
export const timingModeLabel = (mode: LiveServiceMode): TranslationKey => `live_service_mode_${mode}`
export const timingCountText = (stats: TimingStats) => String(stats.count)
export const timingMinutes = (value: number | null) => value === null ? "—" : String(Math.round(value * 100) / 100)
export const timingWeekLabel = (date: string) => formatDate(date)

const DAY = /^\d{4}-\d{2}-\d{2}$/
export function isTimingDay(value: unknown): value is string {
  if (typeof value !== "string" || !DAY.test(value)) return false
  const dt = new Date(value + "T00:00:00Z")
  return Number.isFinite(dt.getTime()) && dt.toISOString().slice(0, 10) === value
}
export const validTimingRange = (range: TimingRange) => isTimingDay(range.from) && isTimingDay(range.to) && range.from <= range.to
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v)
const txt = (v: unknown, length: number) => typeof v === "string" && v.length <= length ? v : null
const int = (v: unknown,min:number,max:number):v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max
const state = (v: unknown): v is LiveServiceState => SERVICE_STATES.includes(v as LiveServiceState)
const stamp = (value: unknown): number | null => {
  // Only actual saved instants, not a calendar date, empty string, UTC guessed from local clock or update timestamp.
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) return null
  if (!isTimingDay(value.slice(0,10))) return null
  const n = Date.parse(value)
  return Number.isFinite(n) ? n : null
}

/** Deliberately omit card labels, guests, allergy details, order refs, event actors and notes from report data. */
export function projectTimingCard(row: unknown): TimingCard {
  if (!object(row) || typeof row.id !== "string" || !object(row.data)) throw new Error("service-report-row")
  const d=row.data
  if(!isTimingDay(d.date)||!SERVICE_MODES.includes(d.mode as LiveServiceMode)||!Array.isArray(d.tickets)||d.tickets.length>500) throw new Error("service-report-data")
  const ids=new Set<string>()
  const tickets=d.tickets.map((ticket):TimingTicket=>{
    if(!object(ticket)||typeof ticket.id!=="string"||ids.has(ticket.id)||!int(ticket.seat,0,200)||!int(ticket.course,1,99)||!state(ticket.state)) throw new Error("service-report-ticket")
    ids.add(ticket.id)
    const dish=txt(ticket.dish,160),menuLabel=txt(ticket.menuLabel,100),station=txt(ticket.station,80)
    const recipeId=ticket.recipeId===null?null:txt(ticket.recipeId,120),menuId=ticket.menuId===null?null:txt(ticket.menuId,120)
    if(dish===null||menuLabel===null||station===null||recipeId===null&&ticket.recipeId!==null||menuId===null&&ticket.menuId!==null) throw new Error("service-report-label")
    const events=Array.isArray(ticket.events)&&ticket.events.length<=30&&ticket.events.every(e=>object(e)&&state(e.state))
      ? ticket.events.map(e=>({state:e.state as LiveServiceState,at:e.at})) : null
    return {id:ticket.id,seat:ticket.seat,course:ticket.course,dish,recipeId,menuId,menuLabel,station,state:ticket.state,events}
  })
  return {id:row.id,date:d.date,mode:d.mode as LiveServiceMode,arrivedAt:d.arrivedAt,seatedAt:d.seatedAt,departedAt:d.departedAt,tickets}
}

type Stamps = Partial<Record<LiveServiceState, number>>
/** Validate the entire recorded state path. Only hold/call can repeat, and their previous intervals are never reused. */
function observed(ticket: TimingTicket): Stamps | null {
  if (!ticket.events?.length || ticket.events[0].state!=="hold") return null
  let previous: LiveServiceState | null=null, last: number|null=null
  const times: Stamps={}
  for(const event of ticket.events){
    const at=stamp(event.at)
    if(at===null||(last!==null&&at<last))return null
    if(previous!==null && !((previous==="hold"&&event.state==="called")||(previous==="called"&&(event.state==="hold"||event.state==="fire"))||
      (previous==="fire"&&event.state==="ready")||(previous==="ready"&&event.state==="sent")||(previous==="sent"&&event.state==="delivered")))return null
    times[event.state]=at; previous=event.state; last=at
  }
  return previous===ticket.state?times:null
}
function diff(a: number|null|undefined,b: number|null|undefined):number|null {
  return a!=null&&b!=null&&b>=a?(b-a)/60_000:null
}
const add=(array:number[],value:number|null)=>{if(value!==null)array.push(value)}
function quantile(sorted:readonly number[],fraction:number):number {
  const pos=(sorted.length-1)*fraction,i=Math.floor(pos),x=sorted[i],y=sorted[Math.ceil(pos)]
  return x+(y-x)*(pos-i)
}
export function timingStats(input:readonly number[]):TimingStats {
  const sorted=input.filter(n=>Number.isFinite(n)&&n>=0).sort((a,b)=>a-b),count=sorted.length
  if(!count)return {count:0,mean:null,median:null,p90:null,outliers:null}
  const q1=quantile(sorted,.25),q3=quantile(sorted,.75),threshold=q3+1.5*(q3-q1)
  return {count,mean:sorted.reduce((a,b)=>a+b,0)/count,median:quantile(sorted,.5),p90:quantile(sorted,.9),outliers:count>=4?sorted.filter(n=>n>threshold).length:null}
}
export const timingDishKey=(ticket:TimingTicket) => ticket.recipeId?JSON.stringify(["recipe",ticket.recipeId]):JSON.stringify(["recorded",ticket.dish])
export const timingStationKey=(ticket:TimingTicket) => JSON.stringify([ticket.station])
export function timingContext(card:TimingCard) {
  // Group by exact menu identities or recorded labels for legacy/manual rows, not display name alone.
  // Mixed menus form their own context; unspecified cards cannot join a named menu cohort.
  const keys=new Map<string,string>()
  let unspecified=!card.tickets.length
  for(const t of card.tickets){
    const key=t.menuId?JSON.stringify(["id",t.menuId]):t.menuLabel?JSON.stringify(["label",t.menuLabel]):null
    if(key)keys.set(key,t.menuLabel||"—");else unspecified=true
  }
  const menuNames=[...keys.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([,name])=>name)
  return {key:JSON.stringify([[...keys.keys()].sort(),unspecified]),menuNames,unspecified}
}
export function timingContextLabel(context:{menuNames:string[];unspecified:boolean},t:(key:TranslationKey)=>string):string {
  return [...context.menuNames,...(context.unspecified?[t("service_timing_unassigned_menu")]:[])].join(" + ")||t("service_timing_unassigned_menu")
}
const emptyStats=()=>Object.fromEntries(TIMING_METRICS.map(key=>[key,[] as number[]])) as Record<TimingMetric,number[]>
const emptyTicketStats=()=>Object.fromEntries(TICKET_METRICS.map(key=>[key,[] as number[]])) as Record<TicketMetric,number[]>
function ticketSummary(values:Record<TicketMetric,number[]>):Record<TicketMetric,TimingStats> {
  return Object.fromEntries(TICKET_METRICS.map(key=>[key,timingStats(values[key])])) as Record<TicketMetric,TimingStats>
}
function weekOf(day:string):string {
  const d=new Date(day+"T00:00:00Z");d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);return d.toISOString().slice(0,10)
}
function localHour(when:number):number{return new Date(when).getHours()}
interface Bucket { label:string; stats:Record<TicketMetric,number[]> }
interface GroupBucket {
  context: ReturnType<typeof timingContext>; mode:LiveServiceMode; cardCount:number; metrics:Record<TimingMetric,number[]>;
  dishes: Map<string,Bucket>; stations:Map<string,Bucket>; weeks:Map<string,{prep:number[];pass:number[];fired:number}>;
  days:Map<string,number>;hours:Map<number,number>;
}
export function buildServiceTimingReport(cards:readonly TimingCard[],range:TimingRange,filters:TimingFilters={}):TimingReportGroup[] {
  if(!validTimingRange(range))throw new Error("service-report-range")
  const groups=new Map<string,GroupBucket>()
  for(const card of cards){
    if(card.date<range.from||card.date>range.to||(filters.mode&&card.mode!==filters.mode))continue
    const context=timingContext(card)
    if(filters.context&&filters.context!==context.key)continue
    const chosen=card.tickets.filter(t=>(!filters.dish||timingDishKey(t)===filters.dish)&&(!filters.station||timingStationKey(t)===filters.station))
    if(!chosen.length&&(filters.dish||filters.station))continue
    const key=JSON.stringify([card.mode,context.key]);let group=groups.get(key)
    if(!group){group={context,mode:card.mode,cardCount:0,metrics:emptyStats(),dishes:new Map(),stations:new Map(),weeks:new Map(),days:new Map(),hours:new Map()};groups.set(key,group)}
    group.cardCount++
    const observations=card.tickets.map(ticket=>({ticket,times:observed(ticket)}))
    // Card and inter-course durations cannot be redefined by filtering out dishes/stations.
    if(!filters.dish&&!filters.station){
      const arrivals=stamp(card.arrivedAt),seated=stamp(card.seatedAt),departed=stamp(card.departedAt)
      const delivered=observations.filter(o=>o.ticket.state==="delivered")
      const completeDelivery=delivered.every(o=>o.times?.delivered!=null)
      const times=completeDelivery?delivered.map(o=>o.times!.delivered!):[]
      const first=times.length?Math.min(...times):null,last=times.length?Math.max(...times):null
      const validArrival=arrivals!==null&&(card.seatedAt==null||(seated!==null&&seated>=arrivals))
      const coherentEnd=card.departedAt==null||(departed!==null&&arrivals!==null&&departed>=arrivals&&(seated===null||departed>=seated)&&completeDelivery&&(last===null||departed>=last))
      if(validArrival&&coherentEnd&&first!==null&&(seated===null||first>=seated)) add(group.metrics.first,diff(arrivals,first))
      if(validArrival&&coherentEnd&&departed!==null&&(first===null||first>=arrivals!&&(seated===null||first>=seated)))add(group.metrics.duration,diff(arrivals,departed))
      // Same seat and recorded menu, consecutive course numbers. Require all
      // dishes in each course delivered; compare previous LAST to next FIRST.
      const sequences=new Map<string,Map<number,(number|null)[]>>()
      for(const {ticket,times} of observations){
        const sequenceKey=JSON.stringify([ticket.seat,ticket.menuId??null,ticket.menuId?null:ticket.menuLabel])
        let sequence=sequences.get(sequenceKey);if(!sequence){sequence=new Map();sequences.set(sequenceKey,sequence)}
        const entries=sequence.get(ticket.course)??[];entries.push(times?.delivered??null);sequence.set(ticket.course,entries)
      }
      for(const sequence of sequences.values())for(const [course,values] of sequence){
        const next=sequence.get(course+1)
        if(!next||values.some(v=>v===null)||next.some(v=>v===null))continue
        add(group.metrics.courses,diff(Math.max(...values as number[]),Math.min(...next as number[])))
      }
    }
    const week=weekOf(card.date);let weekData=group.weeks.get(week)
    if(!weekData){weekData={prep:[],pass:[],fired:0};group.weeks.set(week,weekData)}
    for(const {ticket,times} of observations){
      if(!times||!chosen.includes(ticket))continue
      const values:Record<TicketMetric,number|null>={prep:diff(times.fire,times.ready),pass:diff(times.ready,times.sent),readyDelivered:diff(times.ready,times.delivered),transfer:diff(times.sent,times.delivered)}
      const bucket=(map:Map<string,Bucket>,key:string,label:string)=>{let b=map.get(key);if(!b){b={label,stats:emptyTicketStats()};map.set(key,b)};return b.stats}
      const dish=bucket(group.dishes,timingDishKey(ticket),ticket.dish),station=bucket(group.stations,timingStationKey(ticket),ticket.station)
      for(const metric of TICKET_METRICS){add(group.metrics[metric],values[metric]);add(dish[metric],values[metric]);add(station[metric],values[metric])}
      add(weekData.prep,values.prep);add(weekData.pass,values.pass)
      if(times.fire!==undefined){weekData.fired++;group.days.set(card.date,(group.days.get(card.date)??0)+1);const hour=localHour(times.fire);group.hours.set(hour,(group.hours.get(hour)??0)+1)}
    }
  }
  const breakdown=(map:Map<string,Bucket>)=>[...map.entries()].map(([key,b])=>({key,label:b.label,stats:ticketSummary(b.stats)})).sort((a,b)=>(b.stats.prep.median??-1)-(a.stats.prep.median??-1)||a.label.localeCompare(b.label))
  return [...groups.entries()].map(([key,g])=>({
    key,mode:g.mode,menuNames:g.context.menuNames,unspecified:g.context.unspecified,cardCount:g.cardCount,
    stats:Object.fromEntries(TIMING_METRICS.map(metric=>[metric,timingStats(g.metrics[metric])])) as Record<TimingMetric,TimingStats>,
    dishes:breakdown(g.dishes),stations:breakdown(g.stations),
    weeks:[...g.weeks.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([date,w])=>({date,prep:timingStats(w.prep),pass:timingStats(w.pass),fired:w.fired})),
    days:[...g.days.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([date,fired])=>({date,fired})),
    hours:[...g.hours.entries()].sort(([a],[b])=>a-b).map(([hour,fired])=>({hour,fired})),
  })).sort((a,b)=>a.mode.localeCompare(b.mode)||a.menuNames.join().localeCompare(b.menuNames.join()))
}
