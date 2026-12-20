"use client"

/**
 * /admin → Personas → Salud (docs/451): en qué está cada cuenta según lo que hizo en su cocina,
 * y el seguimiento privado de cada una (etapa, notas y próximo paso; migración 0052).
 */

import { useState } from "react"
import { CalendarClock, HeartPulse, Star } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DateField } from "@/components/ui/date-field"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { useToast } from "@/hooks/use-toast"
import { useLanguage } from "@/contexts/language-context"
import { AccountLink } from "@/components/admin/account-link"
import { AdminCard, EmptyState, ErrorState, KpiCard, KpiGrid, LoadingBlock, useAdminData } from "@/components/admin/ui"
import { PulseFilterBar, businessTypeName, usePulse } from "@/components/admin/pulse-ui"
import { countryName } from "@/lib/admin-format"
import { CRM_NOTES_MAX, CRM_STAGES, dueCrm, type CrmEntry, type CrmStage } from "@/lib/admin/crm"
import { HEALTH, type AccountPulse, type Health } from "@/lib/admin/pulse"
import { formatDate, toIsoDate } from "@/lib/date-format"
import { getPlanBySlug } from "@/lib/plans"

const TONE: Partial<Record<Health, "good" | "warn">> = { recurring: "good", operating: "good", at_risk: "warn" }
const PAGE = 20

export function AccountHealthPanel() {
  const { t } = useLanguage()
  const { data, loading, error, reload, filters, setFilters } = usePulse()
  const crm = useAdminData<{ available: boolean; entries: CrmEntry[] }>("/api/admin/crm")
  const [state, setState] = useState<Health | "all">("all")
  const [shown, setShown] = useState(PAGE)
  const [editing, setEditing] = useState<string | null>(null)
  if (error && !data) return <ErrorState onRetry={() => reload(true)} />

  const entries = new Map((crm.data?.entries ?? []).map((e) => [e.accountId, e]))
  const byId = new Map((data?.accounts ?? []).map((a) => [a.id, a]))
  const due = dueCrm(crm.data?.entries ?? [], toIsoDate(new Date())).filter((e) => byId.has(e.accountId))
  const rows = (data?.accounts ?? [])
    .filter((a) => state === "all" || a.health === state)
    .sort((a, b) => (b.lastWorkAt ?? b.createdAt).localeCompare(a.lastWorkAt ?? a.createdAt))

  return (
    <div className="space-y-4" data-account-health>
      <PulseFilterBar data={data} filters={filters} onChange={setFilters} />
      <KpiGrid cols={4}>
        {HEALTH.map((h) => {
          const n = data?.health.find((x) => x.state === h)?.ids.length ?? 0
          return (
            <KpiCard
              key={h}
              loading={loading && !data}
              label={t(`admin_health_${h}` as never)}
              help={t(`admin_health_${h}_help` as never)}
              value={n}
              tone={n && TONE[h] ? TONE[h] : "default"}
              onClick={() => {
                setState(state === h ? "all" : h)
                setShown(PAGE)
              }}
            />
          )
        })}
      </KpiGrid>

      {due.length > 0 && (
        <AdminCard title={t("admin_crm_due")} icon={CalendarClock}>
          <ul className="divide-y divide-border/60 text-sm">
            {due.map((e) => (
              <li key={e.accountId} className="py-2">
                <AccountLink userId={e.accountId} email={byId.get(e.accountId)!.email} className="font-medium">
                  {byId.get(e.accountId)!.name || byId.get(e.accountId)!.email}
                </AccountLink>
                <p className="text-xs text-muted-foreground">
                  {formatDate(e.nextAt!)} · {t(`admin_crm_stage_${e.stage}` as never)}
                  {e.notes && ` · ${e.notes}`}
                </p>
              </li>
            ))}
          </ul>
        </AdminCard>
      )}

      <AdminCard
        title={state === "all" ? t("admin_health_list") : t(`admin_health_${state}` as never)}
        icon={HeartPulse}
        description={t("admin_health_desc")}
        actions={
          state !== "all" ? (
            <Button variant="ghost" size="sm" onClick={() => setState("all")}>
              {t("admin_health_see_all")}
            </Button>
          ) : undefined
        }
      >
        {crm.data?.available === false && <p className="mb-3 rounded-lg border border-border bg-muted/40 p-3 text-sm text-muted-foreground">{t("admin_crm_unavailable")}</p>}
        {!data ? (
          <LoadingBlock rows={6} />
        ) : !rows.length ? (
          <EmptyState text={t("admin_pulse_no_accounts")} />
        ) : (
          <ul className="divide-y divide-border/60">
            {rows.slice(0, shown).map((a) => (
              <AccountRow
                key={a.id}
                a={a}
                entry={entries.get(a.id)}
                canEdit={crm.data?.available === true}
                open={editing === a.id}
                onToggle={() => setEditing(editing === a.id ? null : a.id)}
                onSaved={() => {
                  setEditing(null)
                  crm.reload(true)
                }}
              />
            ))}
          </ul>
        )}
        {rows.length > shown && (
          <Button variant="outline" size="sm" className="mt-4" onClick={() => setShown(shown + PAGE)}>
            {t("admin_health_more").replace("{n}", String(rows.length - shown))}
          </Button>
        )}
      </AdminCard>
    </div>
  )
}

function AccountRow({ a, entry, canEdit, open, onToggle, onSaved }: { a: AccountPulse; entry?: CrmEntry; canEdit: boolean; open: boolean; onToggle: () => void; onSaved: () => void }) {
  const { t } = useLanguage()
  return (
    <li className="space-y-1 py-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <AccountLink userId={a.id} email={a.email} className="font-medium">
          {a.name || a.email}
        </AccountLink>
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          {a.ambassador && (
            <span className="inline-flex items-center gap-1 text-success">
              <Star className="h-3.5 w-3.5" />
              {t("admin_health_ambassador")}
            </span>
          )}
          {t(`admin_health_${a.health}` as never)}
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        {[getPlanBySlug(a.plan).name, countryName(a.country), a.businessType ? businessTypeName(a.businessType, t as never) : null].filter(Boolean).join(" · ")}
      </p>
      <p className="text-xs tabular-nums text-muted-foreground">
        {t("admin_health_line").replace("{ingredients}", String(a.ingredients)).replace("{recipes}", String(a.recipes)).replace("{days}", String(a.workDays30))}
        {" · "}
        {a.lastWorkAt ? t("admin_health_last").replace("{date}", formatDate(a.lastWorkAt)) : t("admin_health_never")}
      </p>
      {entry && !open && (
        <p className="text-xs text-foreground">
          {t(`admin_crm_stage_${entry.stage}` as never)}
          {entry.nextAt && ` · ${formatDate(entry.nextAt)}`}
          {entry.notes && ` · ${entry.notes}`}
        </p>
      )}
      {canEdit && (
        <Button variant="ghost" size="sm" className="-ml-3" onClick={onToggle} aria-expanded={open}>
          {t(open ? "admin_pulse_close" : entry ? "admin_crm_edit" : "admin_crm_add")}
        </Button>
      )}
      {open && <CrmForm accountId={a.id} entry={entry} onSaved={onSaved} />}
    </li>
  )
}

function CrmForm({ accountId, entry, onSaved }: { accountId: string; entry?: CrmEntry; onSaved: () => void }) {
  const { t } = useLanguage()
  const { toast } = useToast()
  const [stage, setStage] = useState<CrmStage>(entry?.stage ?? "to_contact")
  const [notes, setNotes] = useState(entry?.notes ?? "")
  const [nextAt, setNextAt] = useState(entry?.nextAt ?? "")
  const [saving, setSaving] = useState(false)
  const save = async () => {
    setSaving(true)
    try {
      const res = await fetch("/api/admin/crm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accountId, stage, notes, nextAt }) })
      if (!res.ok) throw new Error()
      toast({ title: t("admin_crm_saved") })
      onSaved()
    } catch {
      toast({ title: t("admin_crm_error"), variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }
  return (
    <div className="grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label>{t("admin_crm_stage")}</Label>
        <Select value={stage} onValueChange={(v) => setStage(v as CrmStage)}>
          <SelectTrigger className="w-full" aria-label={t("admin_crm_stage")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CRM_STAGES.map((s) => (
              <SelectItem key={s} value={s}>
                {t(`admin_crm_stage_${s}` as never)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`next-${accountId}`}>{t("admin_crm_next")}</Label>
        <DateField id={`next-${accountId}`} value={nextAt} onChange={setNextAt} />
      </div>
      <div className="space-y-1.5 sm:col-span-2">
        <Label htmlFor={`notes-${accountId}`}>{t("admin_crm_notes")}</Label>
        <Textarea id={`notes-${accountId}`} value={notes} maxLength={CRM_NOTES_MAX} rows={3} onChange={(e) => setNotes(e.target.value)} />
      </div>
      <Button size="sm" className="justify-self-start" onClick={save} disabled={saving}>
        {t("admin_crm_save")}
      </Button>
    </div>
  )
}
