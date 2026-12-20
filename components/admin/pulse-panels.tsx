"use client"

/**
 * Pantallas del pulso (docs/451): las cifras de «Hoy» con su período anterior y las cuentas
 * detrás, los canales de llegada y la conexión entre módulos. Todo sale de /api/admin/pulse.
 */

import { useState } from "react"
import { Activity, CalendarCheck, CreditCard, GitBranch, Hourglass, MessageCircle, Megaphone, Rocket, UserPlus, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/contexts/language-context"
import { AccountLink } from "@/components/admin/account-link"
import { AdminCard, DailyBars, EmptyState, ErrorState, KpiCard, KpiGrid, LoadingBlock } from "@/components/admin/ui"
import { PulseAccounts, PulseFilterBar, formatHours, usePulse, type PulseResponse } from "@/components/admin/pulse-ui"
import { formatDate } from "@/lib/date-format"
import { AI_CHANNELS, type AccountPulse, type ContactReason, type Metric } from "@/lib/admin/pulse"

type MetricKey = "newAccounts" | "activatedNew" | "worked" | "workedSeveralDays" | "promoEnding" | "paying"
const METRICS: { key: MetricKey; icon: typeof Activity; tone?: "warn" | "good" }[] = [
  { key: "newAccounts", icon: UserPlus },
  { key: "activatedNew", icon: Rocket },
  { key: "worked", icon: Activity },
  { key: "workedSeveralDays", icon: CalendarCheck },
  { key: "promoEnding", icon: Hourglass, tone: "warn" },
  { key: "paying", icon: CreditCard, tone: "good" },
]

export function TodayPulse({ onOpenHealth }: { onOpenHealth: () => void }) {
  const { t } = useLanguage()
  const { data, loading, error, reload, filters, setFilters } = usePulse()
  const [open, setOpen] = useState<MetricKey | null>(null)
  if (error && !data) return <ErrorState onRetry={() => reload(true)} />
  const sub = (m: Metric) => (m.previous === null ? undefined : t("admin_pulse_before").replace("{n}", String(m.previous)))

  return (
    <section className="space-y-4" data-today-business>
      <div className="space-y-1">
        <h3 className="text-sm font-semibold text-muted-foreground">{t("admin_pulse_title")}</h3>
        <p className="text-sm text-muted-foreground">{t("admin_pulse_desc")}</p>
      </div>
      <PulseFilterBar data={data} filters={filters} onChange={setFilters} />
      <KpiGrid cols={3}>
        {METRICS.map(({ key, icon, tone }) => (
          <KpiCard
            key={key}
            icon={icon}
            label={t(`admin_pulse_${key}` as never)}
            help={t(`admin_pulse_${key}_help` as never)}
            loading={loading && !data}
            value={data?.[key].value ?? "—"}
            tone={tone && data?.[key].value ? tone : "default"}
            sub={data ? sub(data[key]) : undefined}
            onClick={() => setOpen(open === key ? null : key)}
          />
        ))}
      </KpiGrid>
      {data && open && (
        <AdminCard
          title={`${t(`admin_pulse_${open}` as never)} (${data[open].value})`}
          actions={
            <Button variant="ghost" size="sm" onClick={() => setOpen(null)}>
              <X className="h-4 w-4" />
              {t("admin_pulse_close")}
            </Button>
          }
        >
          <PulseAccounts data={data} ids={data[open].ids} />
        </AdminCard>
      )}
      {data && (
        <p className="text-sm text-muted-foreground" data-pulse-base>
          {t("admin_pulse_base")
            .replace("{registered}", String(data.registered))
            .replace("{unconfirmed}", String(data.unconfirmed))
            .replace("{internal}", String(data.internal))
            .replace("{external}", String(data.external))}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <AdminCard title={t("admin_contact_title")} icon={MessageCircle} description={t("admin_contact_desc")}>
          {!data ? <LoadingBlock rows={4} /> : <ContactList rows={data.contact} />}
          <Button variant="outline" size="sm" className="mt-4" onClick={onOpenHealth}>
            {t("admin_contact_all")}
          </Button>
        </AdminCard>
        <AdminCard title={t("admin_weekly_title")} icon={Activity} description={t("admin_weekly_desc")}>
          {!data ? (
            <LoadingBlock rows={4} />
          ) : (
            <div className="space-y-5">
              <WeeklyBars data={data} field="worked" label={t("admin_weekly_worked")} />
              <WeeklyBars data={data} field="signups" label={t("admin_weekly_signups")} />
            </div>
          )}
        </AdminCard>
      </div>
    </section>
  )
}

function WeeklyBars({ data, field, label }: { data: PulseResponse; field: "worked" | "signups"; label: string }) {
  const now = data.weekly[data.weekly.length - 1]?.[field] ?? 0
  return (
    <div className="space-y-2">
      <p className="flex items-baseline justify-between gap-3 text-sm font-medium text-foreground">
        {label} <span className="tabular-nums">{now}</span>
      </p>
      <DailyBars height={64} data={data.weekly.map((w) => ({ label: w.weekStart, value: w[field] }))} />
    </div>
  )
}

function ContactList({ rows }: { rows: { account: AccountPulse; reason: ContactReason }[] }) {
  const { t } = useLanguage()
  if (!rows.length) return <EmptyState text={t("admin_contact_empty")} />
  return (
    <ul className="divide-y divide-border/60" data-contact-list>
      {rows.map(({ account: a, reason }) => (
        <li key={a.id} className="space-y-0.5 py-2.5 text-sm">
          <AccountLink userId={a.id} email={a.email} className="font-medium">
            {a.name || a.email}
          </AccountLink>
          <p className="text-xs text-muted-foreground">
            {t(`admin_contact_${reason}` as never)
              .replace("{date}", a.planExpiresAt ? formatDate(a.planExpiresAt) : "")
              .replace("{last}", a.lastWorkAt ? formatDate(a.lastWorkAt) : "")
              .replace("{recipes}", String(a.recipes))
              .replace("{ingredients}", String(a.ingredients))
              .replace("{days}", String(a.workDays30))}
          </p>
        </li>
      ))}
    </ul>
  )
}

/** Números → Canales. */
export function ChannelsPanel() {
  const { t } = useLanguage()
  const { data, loading, error, reload, filters, setFilters } = usePulse()
  if (error && !data) return <ErrorState onRetry={() => reload(true)} />
  const ai = (data?.channels ?? []).filter((c) => AI_CHANNELS.includes(c.channel))
  const sum = (f: "signed" | "activated" | "recurring" | "paying") => ai.reduce((s, c) => s + c[f], 0)
  return (
    <div className="space-y-4" data-channels>
      <PulseFilterBar data={data} filters={filters} onChange={setFilters} />
      <KpiGrid cols={4}>
        {(["signed", "activated", "recurring", "paying"] as const).map((f) => (
          <KpiCard key={f} loading={loading && !data} label={t(`admin_channels_ai_${f}` as never)} value={sum(f)} />
        ))}
      </KpiGrid>
      <AdminCard title={t("admin_channels_title")} icon={Megaphone} description={t("admin_channels_desc")} help={t("admin_channels_help")}>
        {!data ? (
          <LoadingBlock rows={5} />
        ) : !data.channels.length ? (
          <EmptyState text={t("admin_ui_empty")} />
        ) : (
          <ul className="divide-y divide-border/60">
            {data.channels.map((c) => (
              <li key={c.channel} className="space-y-0.5 py-2.5">
                <p className="flex items-baseline justify-between gap-3 text-sm font-medium text-foreground">
                  {t(`admin_channel_${c.channel}` as never)} <span className="tabular-nums">{c.signed}</span>
                </p>
                <p className="text-xs tabular-nums text-muted-foreground">
                  {t("admin_channels_line").replace("{activated}", String(c.activated)).replace("{recurring}", String(c.recurring)).replace("{paying}", String(c.paying))}
                  {c.medianHours !== null && ` · ${t("admin_channels_time").replace("{time}", formatHours(c.medianHours, t))}`}
                </p>
              </li>
            ))}
          </ul>
        )}
      </AdminCard>
    </div>
  )
}

/** Números → Conexión entre módulos. */
export function ModuleChainPanel() {
  const { t } = useLanguage()
  const { data, error, reload, filters, setFilters } = usePulse()
  if (error && !data) return <ErrorState onRetry={() => reload(true)} />
  return (
    <div className="space-y-4" data-chain>
      <PulseFilterBar data={data} filters={filters} onChange={setFilters} />
      <AdminCard title={t("admin_chain_title")} icon={GitBranch} description={t("admin_chain_desc")} help={t("admin_chain_help")}>
        {!data ? (
          <LoadingBlock rows={8} />
        ) : (
          <ol className="space-y-4">
            {data.chain.map((c, i) => {
              const pct = c.withAccess ? Math.round((c.using / c.withAccess) * 100) : 0
              return (
                <li key={c.step} className="space-y-1">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="font-medium text-foreground">
                      {i + 1}. {t(`admin_chain_${c.step}` as never)}
                    </span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      <span className="font-semibold text-foreground">{c.withAccess ? `${pct}%` : "—"}</span> · {t("admin_chain_using").replace("{using}", String(c.using)).replace("{access}", String(c.withAccess))}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary/80" style={{ width: `${pct}%` }} />
                  </div>
                  {c.fromPrevious && c.fromPrevious.of > 0 && (
                    <p className="text-xs text-muted-foreground">
                      {t("admin_chain_from")
                        .replace("{moved}", String(c.fromPrevious.moved))
                        .replace("{of}", String(c.fromPrevious.of))
                        .replace("{previous}", t(`admin_chain_${data.chain[i - 1].step}` as never))}
                    </p>
                  )}
                </li>
              )
            })}
          </ol>
        )}
      </AdminCard>
      {data && (
        <AdminCard title={t("admin_levels_title")} icon={Activity} description={t("admin_levels_desc")}>
          <KpiGrid cols={3}>
            {(["visit", "interaction", "work"] as const).map((l) => (
              <KpiCard key={l} label={t(`admin_levels_${l}` as never)} value={data.levels[l]} />
            ))}
          </KpiGrid>
        </AdminCard>
      )}
    </div>
  )
}
