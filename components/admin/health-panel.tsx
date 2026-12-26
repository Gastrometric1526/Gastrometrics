"use client"

/** /admin → Sistema (docs/195): base de datos, webhook de Stripe, tareas programadas, correos y configuración. */

import { Activity, Database, Webhook, Timer, Mail, Settings2, CheckCircle2, AlertTriangle, Clock } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import { formatDateTime } from "@/lib/date-format"
import type { TranslationKey } from "@/lib/i18n/translations"
import { AdminCard, BarList, ErrorState, LoadingBlock, SimpleTable, StatusPill, type Status, useAdminData } from "@/components/admin/ui"
import { AdminResendConfirmation } from "@/components/admin/admin-resend-confirmation"
import { EMAIL_LABELS } from "@/lib/i18n/email-labels"
import { AccountLink } from "@/components/admin/account-link"
import { Button } from "@/components/ui/button"
import { healthOverview } from "@/lib/admin/dashboard-status"
import { emailProblemsNeedAttention } from "@/lib/admin/email-problems"
import { useState } from "react"
import type { FounderDeliveryAudit } from "@/lib/services/founder-delivery-audit"

/** Asuntos del correo de confirmación en los 6 idiomas. */
const CONFIRMATION_SUBJECTS = new Set(Object.values(EMAIL_LABELS).map((l) => l.e01_subject))

export interface HealthResponse {
  checkedAt: string
  problems: string[]
  config: { stripeMode: "live" | "test" | "missing"; items: { key: string; set: boolean }[]; siteUrl: string | null }
  checks?: { schema: boolean; crons: boolean; dailySteps: boolean; appEmails: boolean }
  migrations: { id: string; table: string; ok: boolean }[]
  database: { ok: boolean; ms: number | null }
  webhook:
    | { configured: boolean; livemode: boolean | null; healthy: boolean; endpoints: { url: string; events: string[]; status: string; needs: { url?: string; enabled_events?: string[] } | null }[]; checkedAt: string }
    | { error: string }
  crons: { job: string; schedule: string; lastRunAt: string | null; ok: boolean | null; failedSteps: string[]; late: boolean }[]
  dailySteps?: { step: string; failing: boolean; lastOkAt: string | null; failingSince: string | null }[]
  appEmails: { total7d: number | null; byType: { type: string; count: number }[] }
  founderDelivery?: FounderDeliveryAudit
  provider:
    | { available: true; complete: boolean; sampled: number; counts: Record<string, number>; last24h: number; problems: { to: string; subject: string; at: string; status: string }[] }
    | { available: false; reason: string }
}

/** «first_recipe_reminder» → «First recipe reminder» (tipos internos de correo). */
const humanize = (type: string) => {
  const text = type.replace(/[_-]+/g, " ").trim()
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function HealthPanel() {
  const { t } = useLanguage()
  const { data, error, loading, reload } = useAdminData<HealthResponse>("/api/admin/health")
  if (error && !data) return <ErrorState onRetry={() => reload(true)} />
  if (loading && !data) return <LoadingBlock rows={6} />
  if (!data) return null

  const tt = (k: string) => t(k as TranslationKey)
  const overview = healthOverview(data, error)
  // Preserve the last successful detail during a refresh failure, prominently marked as unverified.
  const webhook = data.webhook
  const webhookStatus: Status = "error" in webhook ? "unknown" : !webhook.configured ? "unknown" : webhook.healthy ? "ok" : "bad"
  // Mismo criterio que el aviso: solo los problemas de los últimos 7 días (docs/390).
  const emailStatus: Status = !data.provider.available ? "unknown" : emailProblemsNeedAttention(data.provider.problems) ? "warn" : data.provider.complete ? "ok" : "unknown"
  const cronStatus: Status = data.crons.some((c) => c.ok === false || c.late) ? "bad" : !data.checks?.crons || !data.crons.length || data.crons.some((c) => c.ok === null) ? "unknown" : "ok"
  const configMissing = data.config.items.filter((i) => !i.set)

  const problemLabel = (p: string) => {
    if (p.startsWith("cron:")) return t("admin_health_problem_cron").replace("{job}", tt(`admin_health_job_${p.slice(5).replace(/-/g, "_")}`))
    if (p.startsWith("config:")) return t("admin_health_problem_config").replace("{key}", p.slice(7))
    if (p.startsWith("migration:")) return t("admin_health_problem_migration").replace("{id}", p.slice(10))
    return tt(`admin_health_problem_${p}`)
  }

  return (
    <div className="space-y-6">
      {/* Estado general */}
      <div className={`rounded-xl border px-4 py-3 flex items-start gap-3 ${overview === "ok" ? "border-success/40 bg-success/10" : "border-warning/40 bg-warning/10"}`}>
        {overview === "ok" ? <CheckCircle2 className="h-5 w-5 text-success shrink-0 mt-0.5" /> : <AlertTriangle className="h-5 w-5 text-warning shrink-0 mt-0.5" />}
        <div className="space-y-1">
          <p className="text-sm font-semibold text-foreground">
            {overview === "unknown" ? t("admin_health_unverified") : overview === "ok" ? t("admin_health_all_ok") : t("admin_health_n_problems").replace("{count}", String(data.problems.length))}
          </p>
          {data.problems.length > 0 && (
            <ul className="text-sm text-foreground list-disc pl-5 space-y-0.5">
              {data.problems.map((p) => (
                <li key={p}>{problemLabel(p)}</li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">{t("admin_health_checked").replace("{time}", formatDateTime(data.checkedAt))}</p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <AdminCard title={t("admin_health_db")} icon={Database} help={t("admin_health_db_help")}>
          <div className="flex items-center justify-between">
            <StatusPill status={data.database.ok ? "ok" : "bad"} label={data.database.ok ? t("admin_health_ok") : t("admin_health_down")} />
            {data.database.ms !== null && <span className="text-sm tabular-nums text-muted-foreground">{t("admin_health_ms").replace("{ms}", String(data.database.ms))}</span>}
          </div>
        </AdminCard>

        <AdminCard title={t("admin_health_webhook")} icon={Webhook} help={t("admin_health_webhook_help")}>
          <div className="space-y-2">
            <StatusPill
              status={webhookStatus}
              label={"error" in webhook ? t("admin_health_unknown") : !webhook.configured ? t("admin_health_not_configured") : webhook.healthy ? t("admin_health_ok") : t("admin_health_needs_fix")}
            />
            {!("error" in webhook) &&
              webhook.endpoints.map((e) => (
                <div key={e.url} className="text-xs text-muted-foreground space-y-0.5">
                  <p className="font-mono break-all text-foreground">{e.url}</p>
                  <p>{t("admin_health_events").replace("{count}", String(e.events.length))}</p>
                  {e.needs?.url && <p className="text-destructive">{t("admin_health_webhook_redirect").replace("{url}", e.needs.url)}</p>}
                  {e.needs?.enabled_events && <p className="text-destructive">{t("admin_health_webhook_missing").replace("{events}", e.needs.enabled_events.join(", "))}</p>}
                </div>
              ))}
          </div>
        </AdminCard>
      </div>

      <AdminCard
        title={t("admin_health_crons")}
        icon={Timer}
        help={t("admin_health_crons_help")}
        actions={<StatusPill status={cronStatus} label={cronStatus === "ok" ? t("admin_health_ok") : cronStatus === "bad" ? t("admin_health_needs_fix") : t("admin_health_no_record")} />}
      >
        <SimpleTable
          columns={[
            { key: "job", label: t("admin_col_task") },
            { key: "schedule", label: t("admin_col_schedule") },
            { key: "last", label: t("admin_col_last_run") },
            { key: "state", label: t("admin_col_status"), align: "right" },
          ]}
          rows={data.crons.map((c) => ({
            key: c.job,
            cells: {
              job: (
                <div>
                  <p className="text-foreground">{tt(`admin_health_job_${c.job.replace(/-/g, "_")}`)}</p>
                  <p className="text-xs text-muted-foreground">{tt(`admin_health_job_${c.job.replace(/-/g, "_")}_desc`)}</p>
                </div>
              ),
              schedule: <span className="text-muted-foreground">{t("admin_health_daily_at").replace("{time}", c.schedule)}</span>,
              last: c.lastRunAt ? formatDateTime(c.lastRunAt) : <span className="text-muted-foreground">{t("admin_health_no_record_yet")}</span>,
              state:
                c.ok === null ? (
                  <StatusPill status="unknown" label={t("admin_health_no_record")} />
                ) : c.late ? (
                  <StatusPill status="bad" label={t("admin_health_late")} />
                ) : c.ok ? (
                  <StatusPill status="ok" label={t("admin_health_ok")} />
                ) : (
                  <span className="space-y-1 inline-block text-right">
                    <StatusPill status="bad" label={t("admin_health_failed_steps")} />
                    <span className="block text-xs text-muted-foreground">{c.failedSteps.join(", ")}</span>
                    {c.job === "activation-emails" && <RetryFailedSteps steps={c.failedSteps} onDone={() => reload(true)} />}
                  </span>
                ),
            },
          }))}
        />
      </AdminCard>

      {/* Cada paso de la tarea diaria: el último día que salió bien (docs/396). */}
      {!data.checks?.dailySteps && <AdminCard title={t("admin_health_steps_title")} icon={Clock} help={t("admin_health_steps_help")}><p className="text-sm text-muted-foreground">{t("admin_health_unverified")}</p></AdminCard>}
      {data.dailySteps && data.dailySteps.length > 0 && (
        <AdminCard title={t("admin_health_steps_title")} icon={Clock} help={t("admin_health_steps_help")}>
          <ul className="divide-y divide-border">
            {[...data.dailySteps]
              .sort((a, b) => Number(b.failing) - Number(a.failing))
              .map((s) => (
                <li key={s.step} className="flex flex-col gap-1 py-2 sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-sm text-foreground">
                    {tt(`admin_cron_step_${s.step}`)}
                    <span className="ml-2 text-xs text-muted-foreground">{s.step}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    {s.failing ? (
                      <StatusPill status="bad" label={t("admin_health_step_failing_since").replace("{date}", s.failingSince ? formatDateTime(s.failingSince) : "—")} />
                    ) : (
                      <StatusPill status={s.lastOkAt ? "ok" : "unknown"} label={s.lastOkAt ? t("admin_health_ok") : t("admin_health_no_record")} />
                    )}
                    <span>{t("admin_health_step_last_ok").replace("{date}", s.lastOkAt ? formatDateTime(s.lastOkAt) : t("admin_health_step_never"))}</span>
                  </span>
                </li>
              ))}
          </ul>
        </AdminCard>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <AdminCard
          title={t("admin_health_emails")}
          icon={Mail}
          help={t("admin_health_emails_help")}
          actions={
            <StatusPill status={emailStatus} label={emailStatus === "ok" ? t("admin_health_ok") : emailStatus === "warn" ? t("admin_health_with_problems") : t("admin_health_unknown")} />
          }
        >
          {!data.provider.available ? (
            <p className="text-sm text-muted-foreground">{tt(`admin_health_provider_${data.provider.reason}`)}</p>
          ) : (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                {t("admin_health_emails_sampled").replace("{count}", String(data.provider.sampled)).replace("{day}", String(data.provider.last24h))}
              </p>
              {!data.provider.complete && <p className="text-sm text-muted-foreground">{t("admin_health_unverified")}</p>}
              <BarList
                rows={Object.entries(data.provider.counts)
                  .sort((a, b) => b[1] - a[1])
                  .map(([status, count]) => ({ key: status, label: tt(`admin_health_email_${status}`), value: count }))}
              />
            </div>
          )}
        </AdminCard>

        <AdminCard title={t("admin_health_app_emails")} icon={Activity} help={t("admin_health_app_emails_help")} description={data.checks?.appEmails && data.appEmails.total7d!==null ? t("admin_health_app_emails_total").replace("{count}", String(data.appEmails.total7d)) : undefined}>
          {data.checks?.appEmails ? <BarList rows={data.appEmails.byType.map((r) => ({ key: r.type, label: humanize(r.type), value: r.count }))} empty={t("admin_health_app_emails_empty")} /> : <p className="text-sm text-muted-foreground">{t("admin_health_unverified")}</p>}
        </AdminCard>
      </div>

      {data.founderDelivery && (
        <AdminCard title={t("admin_health_founder_title")} icon={Mail} description={t("admin_health_founder_desc")}>
          {!data.founderDelivery.available ? (
            <p className="text-sm text-muted-foreground">{t("admin_health_founder_unavailable")}</p>
          ) : (
            <div className="space-y-3">
              <BarList rows={["legacy", "reserved", "accepted", "needs_review"].map((key) => ({ key, label: tt(`admin_health_founder_${key}`), value: data.founderDelivery?.available ? data.founderDelivery.counts[key] ?? 0 : 0 }))} />
              <p className="text-sm">{t("admin_health_founder_sample").replace("{count}", String(data.founderDelivery.provider.sampled)).replace("{unknown}", String(data.founderDelivery.provider.unmatchedRecentAccepted))}</p>
              {data.founderDelivery.provider.reason && <p className="text-sm text-muted-foreground">{t("admin_health_founder_provider_unavailable")}</p>}
              <BarList rows={Object.entries(data.founderDelivery.provider.counts).map(([key, value]) => ({ key, label: ["delivered", "sent", "opened", "clicked", "bounced", "failed", "complained", "suppressed", "delivery_delayed", "queued", "scheduled", "canceled"].includes(key) ? tt(`admin_health_email_${key}`) : humanize(key), value }))} empty={t("admin_health_founder_no_sample")} />
              <p className="text-xs text-muted-foreground">{t("admin_health_founder_reply_to").replace("{email}", data.founderDelivery.replyTo)}</p>
            </div>
          )}
        </AdminCard>
      )}

      {data.provider.available && data.provider.problems.length > 0 && (
        <AdminCard title={t("admin_health_email_problems")} icon={AlertTriangle} help={t("admin_health_email_problems_help")}>
          <SimpleTable
            columns={[
              { key: "to", label: t("admin_col_recipient") },
              { key: "subject", label: t("admin_col_subject") },
              { key: "status", label: t("admin_col_status") },
              { key: "date", label: t("admin_col_date"), align: "right" },
              { key: "action", label: "" },
            ]}
            rows={data.provider.problems.map((p, i) => ({
              key: `${p.to}-${i}`,
              cells: {
                // Correo de confirmación que no llegó: se puede reenviar desde aquí (docs/204).
                action: CONFIRMATION_SUBJECTS.has(p.subject) ? <AdminResendConfirmation email={p.to.split(",")[0].trim()} /> : null,
                to: <AccountLink email={p.to.split(",")[0].trim()}>{p.to}</AccountLink>,
                subject: <span className="text-muted-foreground">{p.subject}</span>,
                status: <StatusPill status={p.status === "delivery_delayed" ? "warn" : "bad"} label={tt(`admin_health_email_${p.status}`)} />,
                date: formatDateTime(p.at),
              },
            }))}
          />
        </AdminCard>
      )}

      <AdminCard
        title={t("admin_health_config")}
        icon={Settings2}
        help={t("admin_health_config_help")}
        actions={<StatusPill status={configMissing.length ? "warn" : "ok"} label={configMissing.length ? t("admin_health_n_missing").replace("{count}", String(configMissing.length)) : t("admin_health_ok")} />}
      >
        <div className="space-y-3">
          <p className="text-sm">
            {t("admin_health_stripe_mode")}:{" "}
            <StatusPill
              status={data.config.stripeMode === "live" ? "ok" : data.config.stripeMode === "test" ? "warn" : "bad"}
              label={tt(`admin_health_stripe_${data.config.stripeMode}`)}
            />
          </p>
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {data.config.items.map((i) => (
              <li key={i.key} className="flex items-center justify-between gap-2 rounded-md border border-border px-2.5 py-1.5 text-xs">
                <span className="font-mono">{i.key}</span>
                <StatusPill status={i.set ? "ok" : "bad"} label={i.set ? t("admin_health_set") : t("admin_health_missing")} />
              </li>
            ))}
          </ul>
          {(data.migrations ?? []).length > 0 && (
            <div className="space-y-1.5">
              <p className="text-sm font-medium text-foreground">{t("admin_health_migrations")}</p>
              <p className="text-xs text-muted-foreground">{t("admin_health_migrations_help")}</p>
              <ul className="grid gap-1.5 sm:grid-cols-2">
                {data.migrations.map((m) => (
                  <li key={`${m.id}:${m.table}`} className="flex items-center justify-between gap-2 rounded-md border border-border px-2.5 py-1.5 text-xs">
                    <span className="font-mono">{m.id} · {m.table}</span>
                    <StatusPill status={m.ok ? "ok" : "bad"} label={m.ok ? t("admin_health_migration_ok") : t("admin_health_migration_missing")} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </AdminCard>
    </div>
  )
}

/** Vuelve a correr solo los pasos que fallaron (docs/391): sin duplicar correos, con el mismo candado. */
function RetryFailedSteps({ steps, onDone }: { steps: string[]; onDone: () => void }) {
  const { t } = useLanguage()
  const [state, setState] = useState<{ busy: boolean; message: string | null }>({ busy: false, message: null })
  if (steps.length === 0) return null
  const retry = async () => {
    setState({ busy: true, message: null })
    try {
      const res = await fetch("/api/admin/cron-retry", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ steps }) })
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; stillFailing?: string[] | null }
      const message =
        res.status === 409
          ? t("admin_health_retry_busy")
          : data.ok
            ? t("admin_health_retry_ok")
            : data.stillFailing && data.stillFailing.length > 0
              ? t("admin_health_retry_still").replace("{steps}", data.stillFailing.join(", "))
              : t("admin_health_retry_error")
      setState({ busy: false, message })
      onDone()
    } catch {
      setState({ busy: false, message: t("admin_health_retry_error") })
    }
  }
  return (
    <span className="block pt-1">
      <Button type="button" variant="outline" size="sm" className="min-h-9" disabled={state.busy} onClick={retry}>
        {state.busy ? t("admin_health_retrying") : t("admin_health_retry")}
      </Button>
      {state.message && <span role="status" className="mt-1 block text-xs text-muted-foreground">{state.message}</span>}
    </span>
  )
}
