"use client"
import { useEffect,useState } from "react"
import { Card,CardHeader,CardTitle,CardDescription,CardContent } from "@/components/ui/card"
import { useLanguage } from "@/contexts/language-context"
import { useAuth } from "@/contexts/auth-context"
import { hasFeatureAccess,hasPart,useFeatureAccess,usePart } from "@/lib/plan-access"
import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { selectAllById } from "@/lib/supabase/select-all-by-id"
import { summarizeConfirmedReceipts,type ConfirmedReceipt,type ConfirmedReceiptReport } from "@/lib/confirmed-receipt-report"
import { getUnitLabel } from "@/lib/ingredient-labels"
import { formatDate } from "@/lib/date-format"
import type { Ingredient } from "@/types/ingredient"

export function ConfirmedReceiptReportCard({businessId,ingredients}:{businessId:string;ingredients:Ingredient[]}) {
  const {user}=useAuth()
  const {t,language}=useLanguage()
  const hasReports=useFeatureAccess("stats_panorama")===true
  const seesCosts=usePart("info.costs")===true
  const allowed=hasReports&&seesCosts
  const [report,setReport]=useState<ConfirmedReceiptReport|null>(null),[failed,setFailed]=useState(false)
  const [scope,setScope]=useState("")
  const currentScope=JSON.stringify([user?.id,businessId])
  useEffect(()=>{
    let live=true
    setScope(currentScope);setReport(null);setFailed(false)
    if(!allowed||!user?.id||!hasFeatureAccess("stats_panorama")||!hasPart("info.costs"))return
    const db=getSupabaseBrowserClient() as unknown as {from:(name:string)=>any}
    const from=new Date(Date.now()-30*86400000).toISOString()
    const to=new Date().toISOString()
    void selectAllById<ConfirmedReceipt>(()=>{
      const q=db.from("purchase_receipt_operations").select("id,order_id,currency,confirmed_at,stock_applied,lines").gte("confirmed_at",from).lte("confirmed_at",to)
      return businessId==="main"?q.is("business_id",null).eq("owner_id",user.id):q.eq("business_id",businessId)
    }).then(rows=>{
      if(live&&hasFeatureAccess("stats_panorama")&&hasPart("info.costs"))setReport(summarizeConfirmedReceipts(rows))
    }).catch(()=>{if(live)setFailed(true)})
    return()=>{live=false}
  },[currentScope,businessId,user?.id,allowed])
  const fmt=(n:number)=>n.toLocaleString(language,{maximumFractionDigits:2})
  const currency=(n:number,code:string)=>`${n.toLocaleString(language,{minimumFractionDigits:2,maximumFractionDigits:2})} ${code}`
  const byId=new Map(ingredients.map(i=>[i.id,i.name]))
  const comparisons=report?.comparisons.filter(c=>byId.has(c.ingredientId))??[]
  if(!allowed||scope!==currentScope||(!report&&!failed))return null
  return <Card data-testid="confirmed-receipt-report" className="border-border bg-card">
    <CardHeader><CardTitle className="text-base">{t("receipt_report_title")}</CardTitle><CardDescription>{t("receipt_report_desc")}</CardDescription></CardHeader>
    <CardContent className="space-y-4">
      {failed?<p className="text-sm text-muted-foreground" role="status">{t("receipt_report_unavailable")}</p>:report?.receipts===0?<p className="text-sm text-muted-foreground">{t("receipt_report_empty")}</p>:report&&<>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {([["receipt_report_total",report.receipts],["receipt_report_attached",report.attached],["receipt_report_standalone",report.standalone],["receipt_report_stock",report.stockApplied],["receipt_report_known",report.knownLines],["receipt_report_unknown",report.unknownLines]] as const).map(([label,n])=><div key={label} className="min-w-0 rounded-lg border border-border p-3"><p className="text-xs text-muted-foreground break-words">{t(label)}</p><p className="font-semibold tabular-nums text-lg">{fmt(n)}</p></div>)}
        </div>
        {report.unknownLines>0&&<p className="text-sm text-warning">{t("receipt_report_incomplete")}</p>}
        {report.knownStandalone.length>0&&<div className="rounded-lg border border-border p-3 space-y-1">
          <h3 className="text-sm font-medium">{t("receipt_report_subtotal")}</h3>
          {report.knownStandalone.map(r=><p key={r.currency} className="flex flex-wrap justify-between gap-2 text-sm"><span>{t("receipt_report_valued").replace("{count}",fmt(r.lines))}</span><strong className="tabular-nums">{currency(r.amount,r.currency)}</strong></p>)}
          <p className="text-xs text-muted-foreground">{t("receipt_report_subtotal_note")}</p>
        </div>}
        {comparisons.length>0&&<div>
          <h3 className="text-sm font-medium">{t("receipt_report_variance")}</h3>
          <p className="text-xs text-muted-foreground mb-2">{t("receipt_report_variance_note")}</p>
          <div className="divide-y border-y border-border">{comparisons.slice(0,20).map(c=><div key={JSON.stringify([c.ingredientId,c.unit,c.currency])} className="py-2 space-y-1.5">
            <div className="flex flex-wrap justify-between gap-2"><p className="min-w-0 break-words font-medium text-sm">{byId.get(c.ingredientId)}</p><p className="text-xs text-muted-foreground">{t("receipt_report_suppliers").replace("{count}",fmt(c.suppliers))}</p></div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
              {([["receipt_report_low",c.lowest],["receipt_report_high",c.highest]] as const).map(([label,price])=><div className="rounded-md bg-muted/40 p-2 min-w-0" key={label}><p className="text-xs text-muted-foreground">{t(label)}</p><p className="font-medium tabular-nums break-words">{currency(price.price,c.currency)} / {getUnitLabel(c.unit,language)}</p><p className="text-xs text-muted-foreground">{formatDate(price.date)} · {fmt(price.quantity)} {getUnitLabel(c.unit,language)}</p></div>)}
            </div>
          </div>)}</div>
          {comparisons.length>20&&<p className="text-xs text-muted-foreground">{t("receipt_report_first").replace("{count}",fmt(comparisons.length))}</p>}
        </div>}
      </>}
    </CardContent>
  </Card>
}
