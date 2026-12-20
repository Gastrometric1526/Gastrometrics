"use client"

/** Piezas comunes de las pantallas que leen el pulso (docs/451): datos, filtros y cuentas detrás de una cifra. */

import { useState } from "react"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/contexts/language-context"
import { AccountLink } from "@/components/admin/account-link"
import { useAdminData } from "@/components/admin/ui"
import { countryName } from "@/lib/admin-format"
import { getPlanBySlug } from "@/lib/plans"
import { BUSINESS_TYPES } from "@/lib/types/user"
import type { AccountPulse, ContactReason, Pulse, PulseFilters } from "@/lib/admin/pulse"

export type PulseResponse = Pulse & { contact: { account: AccountPulse; reason: ContactReason }[] }
type T = (key: never) => string

/** «3 horas», «5 días» o «menos de 1 hora». */
export function formatHours(hours: number, t: (key: any) => string): string {
  if (hours < 1) return t("admin_pulse_under_hour")
  if (hours < 48) return t("admin_activation_median_hours").replace("{n}", String(Math.round(hours)))
  return t("admin_activation_median_days").replace("{n}", String(Math.round(hours / 24)))
}

export function businessTypeName(type: string | null, t: T): string {
  const found = BUSINESS_TYPES.find((b) => b.value === type)
  return found ? t(found.labelKey as never) : type || "—"
}

export function usePulse() {
  const [filters, setFilters] = useState<PulseFilters>({})
  const q = new URLSearchParams()
  if (filters.country) q.set("country", filters.country)
  if (filters.plan) q.set("plan", filters.plan)
  if (filters.businessType) q.set("type", filters.businessType)
  if (filters.channel) q.set("channel", filters.channel)
  const state = useAdminData<PulseResponse>(`/api/admin/pulse${q.size ? `?${q}` : ""}`)
  // Una respuesta sin la forma esperada no rompe /admin.
  const data = state.data && Array.isArray(state.data.accounts) ? state.data : null
  return { ...state, data, filters, setFilters }
}

export function PulseFilterBar({ data, filters, onChange }: { data: PulseResponse | null; filters: PulseFilters; onChange: (f: PulseFilters) => void }) {
  const { t } = useLanguage()
  const o = data?.options
  const fields: { key: keyof PulseFilters; label: string; options: { value: string; label: string }[] }[] = [
    { key: "country", label: t("admin_pulse_all_countries"), options: (o?.countries ?? []).map((c) => ({ value: c, label: countryName(c) ?? c })) },
    { key: "plan", label: t("admin_pulse_all_plans"), options: (o?.plans ?? []).map((p) => ({ value: p, label: getPlanBySlug(p).name })) },
    { key: "businessType", label: t("admin_pulse_all_types"), options: (o?.businessTypes ?? []).map((b) => ({ value: b, label: businessTypeName(b, t as T) })) },
    { key: "channel", label: t("admin_pulse_all_channels"), options: (o?.channels ?? []).map((c) => ({ value: c, label: t(`admin_channel_${c}` as never) })) },
  ]
  const active = Object.values(filters).some(Boolean)
  return (
    <div className="flex flex-wrap items-center gap-2" data-pulse-filters>
      {fields.map((f) => (
        <Select key={f.key} value={filters[f.key] ?? "all"} onValueChange={(v) => onChange({ ...filters, [f.key]: v === "all" ? undefined : v })}>
          <SelectTrigger className="w-full sm:w-[180px]" aria-label={f.label}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{f.label}</SelectItem>
            {f.options.map((x) => (
              <SelectItem key={x.value} value={x.value}>
                {x.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ))}
      {active && (
        <Button variant="ghost" size="sm" onClick={() => onChange({})}>
          {t("admin_pulse_clear")}
        </Button>
      )}
    </div>
  )
}

/** Las cuentas detrás de una cifra; cada una abre su ficha. */
export function PulseAccounts({ data, ids }: { data: PulseResponse; ids: string[] }) {
  const { t } = useLanguage()
  const set = new Set(ids)
  const rows = data.accounts.filter((a) => set.has(a.id))
  if (!rows.length) return <p className="text-sm text-muted-foreground">{t("admin_pulse_no_accounts")}</p>
  return (
    <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
      {rows.map((a) => (
        <li key={a.id} className="flex min-h-9 min-w-0 items-center justify-between gap-3 border-b border-border/60">
          <AccountLink userId={a.id} email={a.email} className="min-w-0">
            {a.name || a.email}
          </AccountLink>
          <span className="shrink-0 text-xs text-muted-foreground">{getPlanBySlug(a.plan).name}</span>
        </li>
      ))}
    </ul>
  )
}
