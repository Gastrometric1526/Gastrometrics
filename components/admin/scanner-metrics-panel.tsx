"use client"
import { useEffect, useState } from "react"
import { ScanLine } from "lucide-react"
import { Card,CardHeader,CardTitle,CardDescription,CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { useLanguage } from "@/contexts/language-context"
import { useAdminTick } from "@/components/admin/live"
import { getPlanBySlug } from "@/lib/plans"
import type { TranslationKey } from "@/lib/i18n/translations"

import type { ScannerMetricSummary as Summary } from "@/lib/scanner-metrics"

const dimensions = ["context","plan","outcome","method","error","browser"] as const
const labels:Record<string,TranslationKey> = {
  ingredients:"nav_ingredientes", purchases:"nav_ordenes_compra", inventory:"nav_inventario",sales:"nav_ventas",pos:"nav_salon",receipt:"scanner_metrics_receipt",
  started:"scanner_metrics_started",read:"scanner_metrics_read",confirmed:"scanner_metrics_confirmed",rejected:"scanner_metrics_rejected",duplicate:"scanner_metrics_duplicate",cancelled:"scanner_metrics_cancelled",error:"scanner_metrics_errors",
  camera:"scanner_metrics_camera",photo:"scanner_metrics_photo",keyboard:"scanner_metrics_keyboard",ocr:"admin_ocr_title",manual:"scanner_metrics_manual",
  permission:"scanner_metrics_permission",decode:"scanner_metrics_decode",unavailable:"scanner_metrics_unavailable",network:"scanner_metrics_network",conflict:"scanner_metrics_conflict",invalid:"scanner_metrics_invalid",unknown:"scanner_metrics_unknown",
}
const dimensionKeys:Record<typeof dimensions[number],TranslationKey>={context:"scanner_metrics_context",plan:"admin_col_plan",outcome:"scanner_metrics_outcome",method:"scanner_metrics_method",error:"scanner_metrics_errors",browser:"scanner_metrics_browser"}
export function ScannerMetricsPanel() {
  const {t,language}=useLanguage()
  const tick=useAdminTick()
  const [data,setData]=useState<Summary|null>(null),[failed,setFailed]=useState(false)
  useEffect(()=>{
    const abort=new AbortController()
    void fetch("/api/admin/scanner-metrics",{signal:abort.signal,cache:"no-store"}).then(async r=>{
      if(!r.ok)throw Error("unavailable")
      const value=await r.json() as Summary
      if(!abort.signal.aborted){setData(value);setFailed(false)}
    }).catch(()=>{if(!abort.signal.aborted){setFailed(true);setData(null)}})
    return()=>abort.abort()
  },[tick])
  const fmt=(n:number|null)=>n===null?"—":n.toLocaleString(language)
  const stat=(label:TranslationKey,value:number|null)=> <div className="min-w-0 rounded-lg border border-border p-3"><p className="text-xs text-muted-foreground break-words">{t(label)}</p><p className="font-semibold text-xl tabular-nums break-all">{fmt(value)}</p></div>
  const named=(dimension:string,label:string)=>dimension==="plan"?getPlanBySlug(label).name:({edge:"Edge",chrome:"Chrome",safari:"Safari",firefox:"Firefox"} as Record<string,string>)[label]??(label==="other"?t("scanner_metrics_unknown"):labels[label]?t(labels[label]):t("scanner_metrics_unknown"))
  return <Card data-testid="admin-scanner-metrics">
    <CardHeader>
      <CardTitle className="flex items-center gap-2"><ScanLine className="h-5 w-5 shrink-0 text-primary" />{t("scanner_metrics_title")}</CardTitle>
      <CardDescription>{t("scanner_metrics_description").replace("{days}",String(data?.windowDays??30))}</CardDescription>
    </CardHeader>
    <CardContent className="space-y-4">
      {failed?<p className="text-sm text-muted-foreground" role="status">{t("scanner_metrics_unavailable")}</p>:!data?<Skeleton className="h-20 w-full"/>:data.events===0?<p className="text-sm text-muted-foreground">{t("scanner_metrics_empty")}</p>:<>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {stat("scanner_metrics_events",data.events)}{stat("scanner_metrics_workspaces",data.workspaces)}{stat("scanner_metrics_confirmed_workspaces",data.confirmedWorkspaces)}{stat("scanner_metrics_read",data.readEvents)}
          {stat("scanner_metrics_confirmed",data.confirmedEvents)}{stat("scanner_metrics_rejected",data.rejectedEvents)}{stat("scanner_metrics_duplicate",data.duplicateEvents)}{stat("scanner_metrics_errors",data.errorEvents)}
          {stat("scanner_metrics_duration",data.durationAvgMs)}
        </div>
        <p className="text-xs text-muted-foreground">{t("scanner_metrics_privacy")}</p>
        <div className="grid gap-3 md:grid-cols-2">
          {dimensions.map(dimension=>{
            const rows=data.breakdown.filter(r=>r.dimension===dimension)
            return rows.length>0?<section key={dimension} className="border border-border rounded-lg p-3 min-w-0">
              <h3 className="font-medium text-sm mb-2">{t(dimensionKeys[dimension])}</h3>
              <dl className="space-y-1.5">
                {rows.map(r=><div key={r.label} className="flex justify-between gap-2 text-sm"><dt className="min-w-0 break-words">{named(dimension,r.label)}</dt><dd className="tabular-nums shrink-0">{fmt(r.events)}</dd></div>)}
              </dl>
            </section>:null
          })}
        </div>
      </>}
    </CardContent>
  </Card>
}
