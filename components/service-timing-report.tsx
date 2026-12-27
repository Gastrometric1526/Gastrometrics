"use client"
import { useEffect, useMemo, useState } from "react"
import { useLanguage } from "@/contexts/language-context"
import { Button } from "@/components/ui/button"
import { DateField } from "@/components/ui/date-field"
import { hasActiveMembership, hasFeatureAccess } from "@/lib/plan-access"
import { fetchServiceTimingCards, LiveServiceError } from "@/lib/storage/live-service"
import { presetReportRange, type ReportPreset } from "@/lib/report-export"
import { SERVICE_MODES, type LiveServiceMode } from "@/lib/live-service"
import { TIMING_METRICS, buildServiceTimingReport, timingModeLabel, timingContext, timingContextLabel, timingDishKey, timingStationKey, timingMetricLabel, timingMinutes, timingWeekLabel, validTimingRange, type TimingCard, type TimingStats } from "@/lib/service-timing-report"
import type { TranslationKey } from "@/lib/i18n/translations"

const selectClass="w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-sm"
const tableClass="w-full text-xs sm:text-sm text-left [&_th]:font-medium [&_th]:text-muted-foreground [&_td]:py-2 [&_th]:py-2 [&_td]:px-2 [&_th]:px-2 [&_tbody_tr]:border-t"
const statsCells=(s:TimingStats)=>[String(s.count),timingMinutes(s.mean),timingMinutes(s.median),timingMinutes(s.p90),timingMinutes(s.outliers)]
export function ServiceTimingReport({userId,businessId}:{userId:string;businessId:string}) {
  const {t}=useLanguage()
  const [preset,setPreset]=useState<ReportPreset>("month")
  const [range,setRange]=useState(()=>presetReportRange("month"))
  const [retry,setRetry]=useState(0)
  const [mode,setMode]=useState<LiveServiceMode>("restaurant")
  const [context,setContext]=useState("")
  const [dish,setDish]=useState("")
  const [station,setStation]=useState("")
  const key=JSON.stringify([userId,businessId,range.from,range.to,retry])
  const [result,setResult]=useState<{key:string;cards:TimingCard[]|null;error?:TranslationKey}>({key:"",cards:null})
  const valid=validTimingRange(range)
  useEffect(()=>{
    if(!valid)return
    let alive=true
    const active=()=>alive&&hasFeatureAccess("pos_pro")&&hasFeatureAccess("stats_panorama")&&!hasActiveMembership()&&(new URLSearchParams(location.search).get("business")||"main")===businessId
    fetchServiceTimingCards({userId,businessId,active},range).then(cards=>{if(active())setResult({key,cards})}).catch(error=>{if(alive)setResult({key,cards:null,error:error instanceof LiveServiceError&&error.reason==="invalid"?"service_timing_limit":"service_timing_load_error"})})
    return ()=>{alive=false}
  },[key,valid,userId,businessId,range.from,range.to])
  const cards=result.key===key?result.cards:null
  const matching=useMemo(()=>cards?.filter(c=>c.mode===mode)??[],[cards,mode])
  const contexts=new Map(matching.map(c=>{const x=timingContext(c);return [x.key,timingContextLabel(x,t)]}))
  const activeContext=contexts.has(context)?context:""
  const tickets=matching.filter(c=>!activeContext||timingContext(c).key===activeContext).flatMap(c=>c.tickets)
  const dishes=new Map(tickets.map(x=>[timingDishKey(x),x.dish]))
  const stations=new Map(tickets.map(x=>[timingStationKey(x),x.station||"—"]))
  const activeDish=dishes.has(dish)?dish:"",activeStation=stations.has(station)?station:""
  const groups=useMemo(()=>cards&&valid?buildServiceTimingReport(cards,range,{mode,context:activeContext,dish:activeDish,station:activeStation}):[],[cards,valid,range,mode,activeContext,activeDish,activeStation])
  const label=(id:string,title:string,value:string,set:(v:string)=>void,items:Map<string,string>,all:string)=><label htmlFor={id} className="space-y-1 text-sm font-medium">{title}<select id={id} className={selectClass} value={value} onChange={e=>set(e.target.value)}><option value="">{all}</option>{[...items].sort((a,b)=>a[1].localeCompare(b[1])).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
  const header=(labels:string[])=><thead><tr>{labels.map((v,i)=><th key={i}>{v}</th>)}</tr></thead>
  const metricHeaders=[t("service_timing_samples"),...( ["mean","median","p90"] as const).map(x=>t(`service_timing_${x}`)+ " ("+t("service_timing_minutes")+")"),t("service_timing_outliers")]
  return <section className="space-y-4 min-w-0" data-testid="service-timing-report">
    <div><h2 className="text-xl font-semibold">{t("service_timing_title")}</h2><p className="text-sm text-muted-foreground">{t("service_timing_desc")}</p></div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <label className="text-sm font-medium space-y-1">{t("sales_history_range_label")}<select className={selectClass} value={preset} onChange={e=>{const p=e.target.value as ReportPreset;setPreset(p);if(p!=="custom")setRange(presetReportRange(p))}}>{(["week","month","year","custom"] as const).map(p=><option key={p} value={p}>{t(p==="custom"?"sales_history_range_custom":`report_export_${p}`)}</option>)}</select></label>
      <div className="text-sm font-medium space-y-1"><label htmlFor="timing-from">{t("sales_history_from_label")}</label><DateField id="timing-from" value={range.from} disabled={preset!=="custom"} onChange={from=>setRange(r=>({...r,from}))}/></div>
      <div className="text-sm font-medium space-y-1"><label htmlFor="timing-to">{t("sales_history_to_label")}</label><DateField id="timing-to" value={range.to} disabled={preset!=="custom"} onChange={to=>setRange(r=>({...r,to}))}/></div>
      <label className="text-sm font-medium space-y-1">{t("service_timing_type")}<select className={selectClass} value={mode} onChange={e=>{setMode(e.target.value as LiveServiceMode);setContext("");setDish("");setStation("")}}>{SERVICE_MODES.map(m=><option key={m} value={m}>{t(timingModeLabel(m))}</option>)}</select></label>
      {label("timing-context",t("service_timing_context"),activeContext,v=>{setContext(v);setDish("");setStation("")},contexts,t("service_timing_all_contexts"))}
      {label("timing-dish",t("service_card_dish"),activeDish,setDish,dishes,t("service_timing_all_dishes"))}
      {label("timing-station",t("live_service_station"),activeStation,setStation,stations,t("service_timing_all_stations"))}
    </div>
    {!valid?<p role="alert">{t("report_export_invalid_range")}</p>:result.key===key&&result.error?<div role="alert" className="space-y-2"><p>{t(result.error)}</p><Button variant="outline" onClick={()=>setRetry(x=>x+1)}>{t("admin_ui_retry")}</Button></div>:!cards?<p role="status">{t("common_loading")}</p>:<>
      <p className="text-xs text-muted-foreground">{t("service_timing_note")}</p>
      {(activeDish||activeStation)&&<p className="text-sm text-muted-foreground">{t("service_timing_filtered_scope")}</p>}
      {!groups.length&&<p className="text-muted-foreground py-6">{t("service_timing_no_data")}</p>}
      {groups.map(g=><article key={g.key} className="border rounded-lg bg-card p-3 sm:p-5 space-y-4 min-w-0">
        <h3 className="font-semibold break-words">{timingContextLabel(g,t)} · {t("service_timing_card_count")}: {g.cardCount}</h3>
        {!TIMING_METRICS.some(m=>g.stats[m].count)&&<p className="text-sm text-muted-foreground">{t("service_timing_no_data")}</p>}
        <div className="overflow-x-auto"><table className={tableClass}>{header([t("report_export_metric"),...metricHeaders])}<tbody>{TIMING_METRICS.filter(m=>!(activeDish||activeStation)||!["first","duration","courses"].includes(m)).map(m=><tr key={m}><td className="font-medium min-w-28">{t(timingMetricLabel(m))}</td>{statsCells(g.stats[m]).map((v,i)=><td key={i}>{v}</td>)}</tr>)}</tbody></table></div>
        {([["service_timing_dishes",g.dishes],["service_timing_stations",g.stations]] as const).map(([title,rows])=>!!rows.length&&<div key={title} className="space-y-2"><h4 className="font-medium">{t(title)}</h4><div className="overflow-x-auto"><table className={tableClass}>{header([t(title),t("service_timing_prep")+" · "+t("service_timing_median"),t("service_timing_samples"),t("service_timing_pass")+" · "+t("service_timing_median"),t("service_timing_samples")])}<tbody>{rows.map(row=><tr key={row.key}><td className="break-words max-w-48">{row.label||"—"}</td><td>{timingMinutes(row.stats.prep.median)}</td><td>{row.stats.prep.count}</td><td>{timingMinutes(row.stats.pass.median)}</td><td>{row.stats.pass.count}</td></tr>)}</tbody></table></div></div>)}
        {!!g.weeks.some(w=>w.fired)&&<div className="space-y-2"><h4 className="font-medium">{t("service_timing_weeks")}</h4><div className="overflow-x-auto"><table className={tableClass}>{header([t("service_timing_week_of"),t("service_timing_prep")+" · "+t("service_timing_median"),t("service_timing_samples"),t("service_timing_pass")+" · "+t("service_timing_median"),t("service_timing_samples"),t("service_timing_fired")])}<tbody>{g.weeks.filter(w=>w.fired).map(w=><tr key={w.date}><td>{timingWeekLabel(w.date)}</td><td>{timingMinutes(w.prep.median)}</td><td>{w.prep.count}</td><td>{timingMinutes(w.pass.median)}</td><td>{w.pass.count}</td><td>{w.fired}</td></tr>)}</tbody></table></div></div>}
        {[{title:"service_timing_day_load" as const,rows:g.days.map(d=>({label:timingWeekLabel(d.date),n:d.fired}))},{title:"service_timing_hour_load" as const,rows:g.hours.map(h=>({label:String(h.hour).padStart(2,"0")+":00",n:h.fired}))}].map(({title,rows})=>rows.length>0&&<div key={title} className="space-y-2"><h4 className="font-medium">{t(title)}</h4>{title==="service_timing_hour_load"&&<p className="text-xs text-muted-foreground">{t("service_timing_hour_note")}: {Intl.DateTimeFormat().resolvedOptions().timeZone}</p>}{rows.map(r=><div key={r.label} className="flex items-center gap-2 text-sm"><span className="w-24 shrink-0">{r.label}</span><div className="flex-1 h-2 rounded bg-muted" aria-hidden="true"><div className="rounded h-full bg-primary" style={{width:100*r.n/Math.max(...rows.map(x=>x.n))+"%"}}/></div><span className="tabular-nums">{r.n}</span></div>)}</div>)}
      </article>)}
    </>}
  </section>
}
