"use client"

import {AdviceSignal} from "@/lib/contextual-guidance/client"
import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { RefreshCw } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import { formatDateTime } from "@/lib/date-format"
import { TEAM_ACTIVITY_ACTION_LABELS, TEAM_ACTIVITY_MODULE_LABELS, TEAM_ACTIVITY_PDF_LABELS, type TeamActivityResult, type TeamActivityBusiness } from "@/lib/services/team-activity"

export function TeamActivityFeed({guidanceUserId}:{guidanceUserId?:string}={}) {
  const { t } = useLanguage()
  const [scope, setScope] = useState("")
  const [revision, setRevision] = useState(0)
  const [businesses, setBusinesses] = useState<TeamActivityBusiness[]>([])
  const [results, setResults] = useState<TeamActivityResult | null>(null)
  const [status, setStatus] = useState<"loading" | "ready" | "error" | "restricted">("loading")
  useEffect(() => {
    const controller = new AbortController()
    setStatus("loading")
    setResults(null)
    fetch(`/api/team/activity${scope ? `?business=${encodeURIComponent(scope)}` : ""}`, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (controller.signal.aborted) return
        if (response.status === 401 || response.status === 403) { setBusinesses([]); setStatus("restricted"); return }
        if (!response.ok) throw new Error("Unavailable")
        const data = await response.json() as TeamActivityResult
        if (!controller.signal.aborted) { setBusinesses(data.businesses); setResults(data); setStatus("ready") }
      }).catch(() => { if (!controller.signal.aborted) setStatus("error") })
    return () => controller.abort()
  }, [scope, revision])
  return <div data-testid="team-activity-feed" className="space-y-2">
    {guidanceUserId&&<AdviceSignal id="extra-09" when={status==="ready"&&results?.events.some(e=>e.module==="pdf"&&e.action==="exported")===true&&!scope} selector='[data-testid="team-activity-feed"]'/>}
    <div className="flex gap-2 items-center">
      <select aria-label={t("team_activity_business_filter")} value={scope} disabled={status === "loading" || status === "restricted"} onChange={event => setScope(event.target.value)} className="min-w-0 flex-1 border rounded-md bg-background px-2 min-h-10 text-sm">
        <option value="">{t("team_activity_all_businesses")}</option>
        {businesses.map(b => <option value={b.id} key={b.id}>{b.name}</option>)}
      </select>
      <Button variant="outline" size="icon" type="button" aria-label={t("team_activity_refresh")} disabled={status === "loading"} onClick={() => setRevision(n => n + 1)}><RefreshCw className="h-4 w-4" /></Button>
    </div>
    <p className="text-xs text-muted-foreground">{t("team_activity_explanation")}</p>
    {status !== "ready" ? <p className="text-sm text-muted-foreground" role="status">{status === "loading" ? t("team_activity_loading") : status === "restricted" ? t("team_activity_restricted") : t("team_activity_error")}</p>
      : results?.events.length ? <ul className="divide-y divide-hairline max-h-44 overflow-y-auto" aria-label={t("team_activity_title")}>
        {results.events.map(event => <li key={event.id} className="py-2">
          <p className="text-sm font-medium break-words">{event.actor || t("team_activity_member")} · {t(TEAM_ACTIVITY_ACTION_LABELS[event.action])}</p>
          <p className="text-xs text-muted-foreground break-words">{event.pdfKind ? t(TEAM_ACTIVITY_PDF_LABELS[event.pdfKind]) : t(TEAM_ACTIVITY_MODULE_LABELS[event.module])} · {event.business.name}</p>
          {event.receipt && <p className="text-xs text-muted-foreground break-words">{t("receipt_audit_summary").replace("{lines}",String(event.receipt.lines)).replace("{unknown}",String(event.receipt.unknownPrices))} · {t(event.receipt.stockApplied?"receipt_audit_stock_yes":"receipt_audit_stock_no")}</p>}
          <time className="text-xs text-muted-foreground" dateTime={event.createdAt}>{formatDateTime(event.createdAt)}</time>
        </li>)}
      </ul> : <p className="text-sm text-muted-foreground py-3" role="status">{t("team_activity_empty")}</p>}
  </div>
}
