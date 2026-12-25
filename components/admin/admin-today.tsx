"use client"

/**
 * «Hoy», la primera pantalla de /admin (rediseño desde cero, docs/292). Responde, de arriba
 * abajo, lo que se pregunta quien entra:
 *   1. ¿Hay algo que atender? → «Para atender hoy», cada línea lleva a resolverla.
 *   2. ¿Cómo va todo? → 6 indicadores de lectura rápida, con el detalle a un toque.
 *   3. ¿Cómo hago…? → accesos rápidos a las tareas de la Guía.
 *   4. ¿Dónde está cada cosa? → el mapa de los otros 4 espacios con todas sus partes.
 */

import { ArrowRight, BarChart3, DollarSign, HeartPulse, Users, Repeat, CreditCard, ChevronDown } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import { ADMIN_SPACES, partInfo, type AdminPartRef, type AdminSpaceId, type AdminTab, type AdminTask } from "@/lib/admin/nav"
import type { RetentionSummary } from "@/lib/admin/retention"
import type { HealthResponse } from "@/components/admin/health-panel"
import { TodayPulse } from "@/components/admin/pulse-panels"
import { TodoCard } from "@/components/admin/overview-panel"
import { QuickTasks } from "@/components/admin/guide-panel"
import { SPACE_ICONS } from "@/components/admin/space-nav"
import { formatMoney, useAdminData } from "@/components/admin/ui"
import { cn } from "@/lib/utils"
import { healthOverview, revenueAvailable, type CheckCoverage, type RevenueSnapshot } from "@/lib/admin/dashboard-status"
import { formatDateTime } from "@/lib/date-format"

export function AdminToday({
  supportWaiting,
  recoveryPending,
  feedbackCounts,
  expiringSoon,
  legalPending,
  countCoverage,
  health,
  onGo,
  onTask,
}: {
  supportWaiting: number
  recoveryPending: number
  feedbackCounts: { total: number; nuevo: number; bug: number }
  expiringSoon: number
  legalPending: number
  countCoverage: CheckCoverage
  health: ReturnType<typeof useAdminData<HealthResponse>>
  onGo: (tab: AdminTab, sub?: string) => void
  onTask: (task: AdminTask) => void
}) {
  const { t } = useLanguage()
  const revenue = useAdminData<RevenueSnapshot>("/api/admin/revenue")
  const retention = useAdminData<RetentionSummary>("/api/admin/retention")
  const rev = revenueAvailable(revenue.data, revenue.error) ? revenue.data : null
  const ret = !retention.error && Number.isFinite(retention.data?.totalAccounts) ? retention.data : null
  const healthState = healthOverview(health.data, health.error)
  const problems = health.data?.problems?.length ?? 0
  const checked = (at?: string) => at ? t("admin_health_checked").replace("{time}", formatDateTime(at)) : undefined
  const noData = t("admin_health_unknown")
  const retLoading = retention.loading && !ret
  const revLoading = revenue.loading && !rev
  const healthLoading = health.loading && !health.data
  const test = rev?.mode === "test" ? t("admin_health_stripe_test") : undefined
  // Keep the existing detailed, filtered pulse below this unfiltered snapshot.
  // Subscription count is not a unique customer count; the detailed pulse provides that.
  const pulse: { key: string; icon: typeof Users; label: string; value: string; loading?: boolean; sub?: string; tone?: "good" | "bad"; go: AdminPartRef }[] = [
    { key: "accounts", icon: Users, label: t("admin_today_accounts"), value: ret ? String(ret.totalAccounts) : noData, loading: retLoading, sub: ret ? t("admin_ov_new_7d").replace("{count}", String(ret.newAccounts7d)) : undefined, go: { tab: "cuentas", sub: "lista" } },
    { key: "active", icon: BarChart3, label: t("admin_today_active"), value: ret ? String(ret.active7d) : noData, loading: retLoading, sub: ret && ret.totalAccounts ? t("admin_today_active_sub").replace("{pct}", String(Math.round((ret.active7d / ret.totalAccounts) * 100))) : undefined, go: { tab: "crecimiento", sub: "numeros" } },
    { key: "mrr", icon: Repeat, label: t("admin_rev_mrr"), value: rev ? formatMoney(rev.mrr, rev.currency) : noData, loading: revLoading, sub: test ?? checked(rev?.checkedAt), go: { tab: "ingresos", sub: "dinero" } },
    { key: "money", icon: DollarSign, label: t("admin_today_collected"), value: rev ? formatMoney(rev.collected30d, rev.currency) : noData, loading: revLoading, sub: test ?? checked(rev?.checkedAt), go: { tab: "ingresos", sub: "dinero" } },
    { key: "subscriptions", icon: CreditCard, label: t("admin_today_subscriptions"), value: rev ? String(rev.activeSubscriptions) : noData, loading: revLoading, sub: test ?? checked(rev?.checkedAt), go: { tab: "ingresos", sub: "dinero" } },
    { key: "system", icon: HeartPulse, label: t("admin_today_system"), value: healthState === "unknown" ? noData : healthState === "bad" ? t("admin_ov_health_n").replace("{count}", String(problems)) : t("admin_ov_health_ok"), loading: healthLoading, sub: checked(health.data?.checkedAt), tone: healthState === "bad" ? "bad" : healthState === "ok" ? "good" : undefined, go: { tab: "sistema", sub: "salud" } },
  ]

  return (
    <div className="space-y-7" data-admin-today>
      <div className="space-y-1.5">
        <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl" data-tour="admin-title">
          {t("admin_home_greeting")}
        </h2>
        <p className="text-muted-foreground">{t("admin_space_hoy_desc")}</p>
      </div>

      <div data-tour="admin-todo">
        <TodoCard
          feedbackCounts={feedbackCounts}
          supportWaiting={supportWaiting}
          recoveryPending={recoveryPending}
          expiringSoon={expiringSoon}
          legalPending={legalPending}
          countCoverage={countCoverage}
          health={health}
          revenue={revenue}
          goTo={(tab, sub) => onGo(tab as AdminTab, sub)}
        />
      </div>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-muted-foreground">{t("admin_today_pulse")}</h3>
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border md:grid-cols-3 xl:grid-cols-6">
          {pulse.map((p) => (
            <button
              key={p.key}
              type="button"
              data-today-pulse={p.key}
              onClick={() => onGo(p.go.tab, p.go.sub)}
              className="group flex min-w-0 flex-col gap-2 bg-card p-3 text-left transition-colors hover:bg-muted/70 focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary sm:p-4"
            >
              <span className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
                <span className="flex min-w-0 items-center gap-1.5 [overflow-wrap:anywhere]">
                  <p.icon className="h-4 w-4 shrink-0" />
                  <span className="min-w-0">{p.label}</span>
                </span>
                <ArrowRight className="hidden h-4 w-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary sm:block" />
              </span>
              {!p.loading ? (
                <span className={cn("text-lg font-semibold tabular-nums [overflow-wrap:anywhere] sm:text-xl", p.tone === "bad" ? "text-destructive" : p.tone === "good" ? "text-success" : "text-foreground")}>{p.value}</span>
              ) : (
                // Cargando (docs/293): antes se veía un «·» suelto mientras llegaban los datos.
                <span className="h-8 w-16 animate-pulse rounded-md bg-muted" aria-label={t("common_loading")} />
              )}
              {p.sub && <span className="text-xs text-muted-foreground">{p.sub}</span>}
            </button>
          ))}
        </div>
      </section>

      <TodayPulse onOpenHealth={() => onGo("cuentas", "salud")} />

      <div data-tour="admin-quick">
        <QuickTasks onTask={onTask} onOpenGuide={() => onGo("guia", "guia")} />
      </div>

      {/* Dónde está cada cosa: los otros espacios con todas sus partes. */}
      <details className="group rounded-xl border border-border bg-card p-4" data-admin-map>
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-foreground [&::-webkit-details-marker]:hidden">{t("admin_today_map")}<ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" /></summary>
        <p className="pb-3 pt-2 text-sm text-muted-foreground">{t("admin_today_map_desc")}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {ADMIN_SPACES.filter((s) => s.id !== "hoy").map((s) => {
            const Icon = SPACE_ICONS[s.id as AdminSpaceId]
            return (
              <div key={s.id} className="space-y-2 rounded-2xl border border-border bg-card p-4">
                <p className="flex items-center gap-2 font-semibold text-foreground">
                  <Icon className="h-4 w-4 text-primary" />
                  {t(s.label)}
                </p>
                <p className="text-sm text-muted-foreground">{t(s.desc)}</p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {s.groups
                    .flatMap((g) => g.parts)
                    .map((p) => {
                      const info = partInfo(p.tab, p.sub)
                      if (!info) return null
                      return (
                        <button
                          key={`${p.tab}:${p.sub}`}
                          type="button"
                          onClick={() => onGo(p.tab, p.sub)}
                          className="rounded-md bg-muted px-2.5 py-1 text-xs text-foreground hover:bg-primary/10 hover:text-primary"
                        >
                          {t(info.label)}
                        </button>
                      )
                    })}
                </div>
              </div>
            )
          })}
        </div>
      </details>
    </div>
  )
}
