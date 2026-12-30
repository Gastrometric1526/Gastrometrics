"use client"

import { useEffect, useState } from "react"
import { DoorOpen, CheckCircle2, SkipForward, Database } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import { useAdminTick } from "@/components/admin/live"
import { AccountLink } from "@/components/admin/account-link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { AdminCard, KpiCard } from "@/components/admin/ui"
import type { WelcomeSummary, WelcomeAccountRow, WelcomeAccountStatus } from "@/lib/welcome-metrics"

/**
 * Bienvenida antes del Dashboard (docs/404), medida (docs/408): cifras arriba y el detalle por
 * paso abajo (orden de docs/316). Cuenta cuentas, no clics.
 */
const statusLabel = {
  done: "admin_welcome_status_done", skipped: "admin_welcome_status_skipped",
  pending: "admin_welcome_status_pending", unrecorded: "admin_welcome_status_unrecorded",
} as const
const PAGE_SIZE = 25
export function WelcomePanel() {
  const { t } = useLanguage()
  const [data, setData] = useState<WelcomeSummary | null>(null)
  const [accounts, setAccounts] = useState<WelcomeAccountRow[]>([])
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState<WelcomeAccountStatus | "all">("all")
  const [page, setPage] = useState(1)
  const [failed, setFailed] = useState(false)

  // En vivo (docs/192): se vuelve a cargar en cada actualización automática.
  const tick = useAdminTick()
  useEffect(() => {
    fetch("/api/admin/welcome")
      .then((res) => res.json())
      .then((json) => (json.error ? setFailed(true) : (setData(json.summary), setAccounts(json.accounts ?? []), setFailed(false))))
      .catch(() => setFailed(true))
  }, [tick])

  const loading = !data && !failed
  const of = (n: number, p: number) => t("admin_welcome_of_shown").replace("{n}", String(n)).replace("{p}", String(p))
  const rows: [string, number][] = data
    ? [
        [t("admin_welcome_row_import1"), data.import1],
        [t("admin_welcome_row_manual1"), data.manual1],
        [t("admin_welcome_row_import2"), data.import2],
        [t("admin_welcome_row_manual2"), data.manual2],
        [t("admin_welcome_row_skipped_hello"), data.skippedAt.hello],
        [t("admin_welcome_row_skipped_1"), data.skippedAt["1"]],
        [t("admin_welcome_row_skipped_2"), data.skippedAt["2"]],
        [t("admin_welcome_row_pending"), data.pending],
      ]
    : []

  const filtered = accounts.filter((a) => (status === "all" || a.status === status) && a.email.toLowerCase().includes(search.trim().toLowerCase()))
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const currentPage = Math.min(page, pageCount)
  return (
    <div className="space-y-4">
      <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">{t("admin_welcome_explainer")}</p>
      {failed && <p className="text-sm text-destructive">{t("admin_welcome_error")}</p>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label={t("admin_welcome_kpi_shown")} value={data?.shown ?? 0} icon={DoorOpen} loading={loading} />
        <KpiCard label={t("admin_welcome_kpi_done")} value={`${data?.donePercent ?? 0} %`} sub={data ? of(data.done, data.donePercent) : undefined} icon={CheckCircle2} tone="good" loading={loading} />
        <KpiCard label={t("admin_welcome_kpi_skipped")} value={`${data?.skippedPercent ?? 0} %`} sub={data ? of(data.skipped, data.skippedPercent) : undefined} icon={SkipForward} tone="warn" loading={loading} />
        <KpiCard label={t("admin_welcome_kpi_with_data")} value={`${data?.withDataPercent ?? 0} %`} sub={data ? of(data.withData, data.withDataPercent) : undefined} icon={Database} loading={loading} help={t("admin_welcome_kpi_with_data_help")} />
      </div>
      {data && (
        <AdminCard title={t("admin_welcome_accounts_title")} description={t("admin_welcome_accounts_desc")}>
          <div className="flex flex-wrap gap-2 pb-3">
            <Input className="max-w-xs" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} placeholder={t("admin_accounts_search_button")} aria-label={t("admin_accounts_search_button")} />
            {(["all", "done", "skipped", "pending", "unrecorded"] as const).map((value) => (
              <Button key={value} type="button" size="sm" variant={status === value ? "default" : "outline"} onClick={() => { setStatus(value); setPage(1) }} aria-pressed={status === value}>
                {value === "all" ? t("admin_welcome_all_accounts") : t(statusLabel[value])}
              </Button>
            ))}
          </div>
          <ul className="divide-y divide-border" data-welcome-accounts>
            {filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE).map((a) => (
              <li key={a.userId} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <div className="min-w-0"><AccountLink email={a.email} userId={a.userId} />{!a.confirmed && <span className="block text-xs text-muted-foreground">{t("admin_accounts_unconfirmed")}</span>}</div>
                <span className="font-medium">{t(statusLabel[a.status])}</span>
              </li>
            ))}
          </ul>
          {filtered.length === 0 && <p className="text-sm text-muted-foreground">{t("admin_welcome_no_accounts")}</p>}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
            <Button size="sm" variant="outline" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>{t("admin_accounts_pagination_prev")}</Button>
            <span className="text-xs text-muted-foreground">{t("admin_accounts_page_of").replace("{page}", String(currentPage)).replace("{total}", String(pageCount))}</span>
            <Button size="sm" variant="outline" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>{t("admin_accounts_pagination_next")}</Button>
          </div>
        </AdminCard>
      )}
      {data && (
        <AdminCard title={t("admin_welcome_detail_title")} description={t("admin_welcome_detail_desc")}>
          {data.shown === 0 ? (
            <p className="text-sm text-muted-foreground">{t("admin_welcome_empty")}</p>
          ) : (
            <ul className="divide-y divide-border">
              {rows.map(([label, n]) => (
                <li key={label} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0 text-foreground">{label}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{n}</span>
                </li>
              ))}
            </ul>
          )}
        </AdminCard>
      )}
    </div>
  )
}
