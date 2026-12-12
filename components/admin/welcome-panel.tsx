"use client"

import { useEffect, useState } from "react"
import { DoorOpen, CheckCircle2, SkipForward, Database } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import { useAdminTick } from "@/components/admin/live"
import { AdminCard, KpiCard } from "@/components/admin/ui"
import type { WelcomeSummary } from "@/lib/welcome-metrics"

/**
 * Bienvenida antes del Dashboard (docs/404), medida (docs/408): cifras arriba y el detalle por
 * paso abajo (orden de docs/316). Cuenta cuentas, no clics.
 */
export function WelcomePanel() {
  const { t } = useLanguage()
  const [data, setData] = useState<WelcomeSummary | null>(null)
  const [failed, setFailed] = useState(false)

  // En vivo (docs/192): se vuelve a cargar en cada actualización automática.
  const tick = useAdminTick()
  useEffect(() => {
    fetch("/api/admin/welcome")
      .then((res) => res.json())
      .then((json) => (json.error ? setFailed(true) : (setData(json.summary), setFailed(false))))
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
