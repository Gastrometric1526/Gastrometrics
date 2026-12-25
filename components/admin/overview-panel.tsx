"use client"

/**
 * /admin → lo más importante en una sola vista (docs/195). Desde docs/281 se parte en dos:
 * - `TodoCard` («Para atender hoy»), arriba del Inicio: mensajes, errores reportados, cobros
 *   fallidos, problemas del sistema, planes por vencer, cancelaciones programadas y avisos
 *   legales pendientes; cada línea lleva a donde se resuelve.
 * - `OverviewNumbers` («En números»), primer bloque de Crecimiento y uso: los números
 *   generales con sus gráficas. Cada número lleva a su área.
 */

import { useState } from "react"
import { Users, UserCheck, CreditCard, DollarSign, Repeat, HeartPulse, CheckCircle2, AlertTriangle, ChevronRight, ListTodo, BarChart3, TrendingUp } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import type { RetentionSummary } from "@/lib/admin/retention"
import type { HealthResponse } from "@/components/admin/health-panel"
import { AdminCard, DailyBars, KpiCard, KpiGrid, LoadingBlock, ErrorState, formatMoney, percentChange, useAdminData } from "@/components/admin/ui"

import { alertCoverage, healthOverview, revenueAvailable, type CheckCoverage, type RevenueSnapshot } from "@/lib/admin/dashboard-status"

export type AdminGoTo = (tab: string, sub?: string) => void

function useOverviewData() {
  const revenue = useAdminData<RevenueSnapshot>("/api/admin/revenue")
  const retention = useAdminData<RetentionSummary>("/api/admin/retention")
  const health = useAdminData<HealthResponse>("/api/admin/health")
  const rev = revenueAvailable(revenue.data, revenue.error) ? revenue.data : null
  return { revenue, retention, health, rev, ret: !retention.error && Number.isFinite(retention.data?.totalAccounts) ? retention.data : null }
}

export function TodoCard({
  feedbackCounts,
  supportWaiting = 0,
  recoveryPending = 0,
  expiringSoon,
  legalPending,
  countCoverage,
  health,
  revenue,
  goTo,
}: {
  feedbackCounts: { total: number; nuevo: number; bug: number }
  supportWaiting?: number
  recoveryPending?: number
  expiringSoon: number
  legalPending: number
  countCoverage: CheckCoverage
  health: ReturnType<typeof useAdminData<HealthResponse>>
  revenue: ReturnType<typeof useAdminData<RevenueSnapshot>>
  goTo: AdminGoTo
}) {
  const { t } = useLanguage()
  const rev = revenueAvailable(revenue.data, revenue.error) ? revenue.data : null
  const coverage = alertCoverage(countCoverage, healthOverview(health.data, health.error), !!rev && rev.mode === "live", (revenue.loading && !revenue.data) || (health.loading && !health.data))
  const todo: { key: string; count: number; label: string; tone: "bad" | "warn" | "info"; onClick: () => void }[] = [
    { key: "failed", count: rev?.failed?.length ?? 0, label: t("admin_todo_failed_payments"), tone: "bad" as const, onClick: () => goTo("ingresos") },
    { key: "system", count: health.data?.problems?.length ?? 0, label: t("admin_todo_system"), tone: "bad" as const, onClick: () => goTo("sistema") },
    { key: "chat", count: supportWaiting, label: t("admin_todo_chat"), tone: "warn" as const, onClick: () => goTo("buzon", "chat") },
    { key: "recovery", count: recoveryPending, label: t("admin_todo_recovery"), tone: "warn" as const, onClick: () => goTo("buzon", "recuperar") },
    { key: "bugs", count: feedbackCounts.bug, label: t("admin_todo_bugs_short"), tone: "bad" as const, onClick: () => goTo("buzon", "mensajes") },
    { key: "unread", count: feedbackCounts.nuevo, label: t("admin_todo_unread_short"), tone: "warn" as const, onClick: () => goTo("buzon", "mensajes") },
    {
      key: "expiring",
      count: expiringSoon,
      label: t("admin_todo_expiring_short"),
      tone: "warn" as const,
      onClick: () => {
        // Abre Cuentas ya ordenada «por vencer» (docs/197).
        try {
          sessionStorage.setItem("gm_admin_accounts_sort", "expiring")
        } catch {}
        goTo("cuentas", "lista")
      },
    },
    { key: "cancel", count: rev?.scheduledCancellations?.length ?? 0, label: t("admin_todo_cancel_scheduled"), tone: "warn" as const, onClick: () => goTo("ingresos") },
    { key: "legal", count: legalPending, label: t("admin_todo_legal_short"), tone: "info" as const, onClick: () => goTo("comunicacion", "legal") },
  ].filter((i) => i.count > 0).sort((a, b) => ["bad", "warn", "info"].indexOf(a.tone) - ["bad", "warn", "info"].indexOf(b.tone))

  const toneCls = { bad: "bg-destructive/10 text-destructive", warn: "bg-warning/10 text-warning", info: "bg-muted text-muted-foreground" }

  return (
    <AdminCard title={t("admin_todo_title")} icon={ListTodo} description={t("admin_todo_desc")}>
      {coverage === "unknown" && (
        <p role="status" className="mb-3 flex items-start gap-2 rounded-lg bg-warning/10 p-3 text-sm text-foreground" data-admin-incomplete><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />{t("admin_todo_incomplete")}</p>
      )}
      {todo.length === 0 && coverage === "loading" ? (
        <LoadingBlock rows={2} />
      ) : todo.length === 0 && coverage === "ready" ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <CheckCircle2 className="h-4 w-4 text-success" />
          {t("admin_todo_clear")}
        </p>
      ) : todo.length > 0 ? (
        <ul className="divide-y divide-border sm:grid sm:grid-cols-2 sm:gap-x-5 sm:divide-y-0">
          {todo.map((item) => (
            <li key={item.key}>
              <button
                type="button"
                onClick={item.onClick}
                className="group flex min-h-11 w-full items-center gap-3 rounded-md px-2 py-2.5 text-left text-sm transition-colors hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
              >
                <span className={`inline-flex min-w-[2rem] justify-center rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums ${toneCls[item.tone]}`}>{item.count}</span>
                <span className="flex-1 text-foreground group-hover:text-primary">{item.label}</span>
                <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-primary" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </AdminCard>
  )
}

export function OverviewNumbers({ goTo }: { goTo: AdminGoTo }) {
  const { t } = useLanguage()
  const { revenue, retention, health, rev, ret } = useOverviewData()
  const money = (n: number) => formatMoney(n, rev?.currency)
  const healthState = healthOverview(health.data, health.error)
  const [accountsPeriod, setAccountsPeriod] = useState<7 | 30>(7)
  const active = ret ? (accountsPeriod === 7 ? ret.active7d : ret.active30d) : null
  const newAccounts = ret ? (accountsPeriod === 7 ? ret.newAccounts7d : ret.newAccounts30d) : null

  return (
    <div className="space-y-6">
      {rev?.mode === "test" && <p className="rounded-lg bg-warning/10 p-3 text-sm">{t("admin_rev_test_mode")}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-3">
        <p className="text-sm font-medium">{t("admin_overview_account_period")}</p>
        <div className="inline-flex rounded-lg bg-muted p-1" role="group" aria-label={t("admin_overview_account_period")}>
          {([7, 30] as const).map(days => <button key={days} type="button" aria-pressed={accountsPeriod === days} data-admin-period={days} onClick={() => setAccountsPeriod(days)} className={`min-h-10 rounded-md px-3 text-xs font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${accountsPeriod === days ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"}`}>{t(days === 7 ? "admin_ret_active_7d" : "admin_ret_active_30d")}</button>)}
        </div>
      </div>
      <KpiGrid cols={3}>
        <KpiCard
          label={t("admin_ov_accounts")}
          help={t("admin_ov_accounts_help")}
          icon={Users}
          loading={retention.loading && !ret}
          value={ret?.totalAccounts ?? "—"}
          sub={newAccounts === null ? undefined : t(accountsPeriod === 7 ? "admin_ov_new_7d" : "admin_ret_new_30d").replace("{count}", String(newAccounts))}
          onClick={() => goTo("cuentas")}
        />
        <KpiCard
          label={t(accountsPeriod === 7 ? "admin_ov_active_7d" : "admin_ret_active_30d")}
          help={t("admin_ret_active_help")}
          icon={UserCheck}
          tone="good"
          loading={retention.loading && !ret}
          value={active ?? "—"}
          sub={ret && ret.totalAccounts && active !== null ? `${Math.round((active / ret.totalAccounts) * 100)}% ${t("admin_ret_of_accounts")}` : undefined}
          onClick={() => goTo("crecimiento", "retencion")}
        />
        <KpiCard
          label={t("admin_today_subscriptions")}
          help={t("admin_rev_mrr_help")}
          icon={CreditCard}
          loading={revenue.loading && !rev}
          value={rev?.activeSubscriptions ?? "—"}
          sub={rev && rev.trialingSubscriptions ? t("admin_rev_trialing").replace("{count}", String(rev.trialingSubscriptions)) : undefined}
          onClick={() => goTo("ingresos")}
        />
        <KpiCard
          label={t("admin_rev_collected_30d")}
          help={t("admin_rev_collected_30d_help")}
          icon={DollarSign}
          tone="good"
          loading={revenue.loading && !rev}
          value={rev ? money(rev.collected30d) : "—"}
          change={rev ? percentChange(rev.collected30d, rev.collectedPrev30d) : undefined}
          changeLabel={t("admin_rev_vs_prev_30d")}
          onClick={() => goTo("ingresos")}
        />
        <KpiCard label={t("admin_rev_mrr")} help={t("admin_rev_mrr_help")} icon={Repeat} loading={revenue.loading && !rev} value={rev ? money(rev.mrr) : "—"} onClick={() => goTo("ingresos")} />
        <KpiCard
          label={t("admin_ov_health")}
          icon={HeartPulse}
          tone={healthState === "bad" ? "bad" : healthState === "ok" ? "good" : "default"}
          loading={health.loading && !health.data}
          value={healthState === "unknown" ? t("admin_health_unknown") : healthState === "bad" ? t("admin_ov_health_n").replace("{count}", String(health.data!.problems.length)) : t("admin_ov_health_ok")}
          onClick={() => goTo("sistema")}
        />
      </KpiGrid>

      <div className="grid gap-6 lg:grid-cols-2">
        <AdminCard title={t("admin_ov_signups_chart")} icon={TrendingUp} help={t("admin_ret_signups_help")}>
          {!ret ? retention.loading ? <LoadingBlock rows={4} /> : <ErrorState onRetry={() => retention.reload(true)} /> : <DailyBars data={(ret.signupsByWeek ?? []).map((w) => ({ label: w.weekStart, value: w.count }))} height={140} />}
        </AdminCard>
        <AdminCard title={t("admin_rev_daily_title")} icon={BarChart3} help={t("admin_rev_daily_help")}>
          {!rev ? revenue.loading ? <LoadingBlock rows={4} /> : <ErrorState onRetry={() => revenue.reload(true)} /> : <DailyBars data={(rev.daily ?? []).map((d) => ({ label: d.day, value: d.amount }))} format={money} height={140} />}
        </AdminCard>
      </div>
    </div>
  )
}
