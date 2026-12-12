"use client"

/**
 * /admin → Personas → Fundadoras (pedido del dueño, docs/396): todas las cocinas fundadoras, en
 * qué está cada una (en sus 30 días, por revisar, conservó, liberó, revocada) y el botón para
 * revocar a una: deja de contar entre las 100 y su lugar pasa a la siguiente cuenta, pero
 * conserva su plan hasta el fin de sus 30 días.
 */

import { useState } from "react"
import { Award, Clock, UserMinus, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/contexts/language-context"
import { useConfirmDialog } from "@/components/confirm-dialog"
import { formatDate } from "@/lib/date-format"
import { getPlanBySlug } from "@/lib/plans"
import type { TranslationKey } from "@/lib/i18n/translations"
import type { FounderStatus } from "@/lib/founder-program"
import type { FounderRow } from "@/lib/services/founder-grant"
import { AdminCard, EmptyState, ErrorState, KpiCard, KpiGrid, LoadingBlock, StatusPill, type Status, useAdminData } from "@/components/admin/ui"
import { AccountLink } from "@/components/admin/account-link"

const STATUS: Record<FounderStatus, Status> = { active: "ok", to_review: "warn", kept: "ok", released: "unknown", revoked: "bad", deleted: "unknown" }

export function FoundersPanel() {
  const { t } = useLanguage()
  const { data, error, loading, reload } = useAdminData<{ founders: FounderRow[]; max: number; minRecipes: number }>("/api/admin/founders")
  const [confirm, confirmDialog] = useConfirmDialog()
  const [busy, setBusy] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)

  if (error && !data) return <ErrorState onRetry={() => reload()} />
  if (loading && !data) return <LoadingBlock rows={4} />
  const founders = data?.founders ?? []
  const max = data?.max ?? 100
  const minRecipes = data?.minRecipes ?? 5
  const count = (s: FounderStatus) => founders.filter((f) => f.status === s).length

  const revoke = async (f: FounderRow) => {
    const who = f.name || f.email || "—"
    const ok = await confirm(t("admin_founders_revoke_confirm").replace("{name}", who).replace("{date}", formatDate(f.periodEnd)), {
      title: t("admin_founders_revoke_title"),
      confirmLabel: t("admin_founders_revoke"),
    })
    if (!ok) return
    setBusy(f.id)
    setNotice(null)
    try {
      const res = await fetch("/api/admin/founders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accountId: f.id }) })
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; granted?: number }
      if (!res.ok || !body.ok) throw new Error("revoke")
      setNotice({ ok: true, text: t(body.granted ? "admin_founders_revoked_granted" : "admin_founders_revoked_free").replace("{name}", who) })
      reload(true)
    } catch {
      setNotice({ ok: false, text: t("admin_founders_revoke_error") })
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-4">
      {confirmDialog}
      <KpiGrid cols={4}>
        <KpiCard icon={Award} label={t("admin_founders_kpi_seat")} value={`${founders.filter((f) => f.holdsSeat).length}`} sub={t("admin_founders_kpi_seat_sub").replace("{max}", String(max))} />
        <KpiCard icon={Users} label={t("admin_founders_kpi_active")} value={count("active")} />
        <KpiCard icon={Clock} label={t("admin_founders_kpi_review")} value={count("to_review")} tone={count("to_review") ? "warn" : "default"} />
        <KpiCard icon={UserMinus} label={t("admin_founders_kpi_out")} value={count("released") + count("revoked")} />
      </KpiGrid>

      <AdminCard title={`${t("admin_block_fundadoras")} (${founders.length})`} icon={Award} description={t("admin_founders_desc").replace("{min}", String(minRecipes))}>
        {notice && <p className={`mb-3 text-sm ${notice.ok ? "text-success" : "text-destructive"}`} role="status">{notice.text}</p>}
        {founders.length === 0 ? (
          <EmptyState text={t("admin_founders_empty")} />
        ) : (
          <ul className="divide-y divide-border">
            {founders.map((f) => {
              const revocable = f.status !== "revoked" && f.status !== "released" && f.status !== "deleted"
              return (
                <li key={f.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-foreground">
                        {f.ordinal ? `#${f.ordinal} · ` : ""}
                        <AccountLink userId={f.id} email={f.email} className="hover:underline">{f.name || f.email || "—"}</AccountLink>
                      </span>
                      <StatusPill status={STATUS[f.status]} label={t(`admin_founders_status_${f.status}` as TranslationKey)} />
                    </div>
                    <p className="text-xs text-muted-foreground break-words">
                      {[
                        f.name && f.email ? f.email : null,
                        `${formatDate(f.grantedAt)} → ${formatDate(f.periodEnd)}`,
                        t("admin_founders_recipes").replace("{n}", String(f.recipes)).replace("{min}", String(minRecipes)),
                        f.planSlug ? `${getPlanBySlug(f.planSlug)?.name || f.planSlug}${f.planExpiresAt ? ` · ${t("admin_founders_until").replace("{date}", formatDate(f.planExpiresAt))}` : ""}` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {f.revokedAt && (
                      <p className="text-xs text-muted-foreground">
                        {t("admin_founders_revoked_line").replace("{date}", formatDate(f.revokedAt)).replace("{who}", f.revokedBy || "—")}
                      </p>
                    )}
                  </div>
                  {revocable && (
                    <Button variant="outline" size="sm" className="min-h-9 shrink-0 self-start" disabled={busy !== null} onClick={() => revoke(f)}>
                      {busy === f.id ? t("admin_founders_revoking") : t("admin_founders_revoke")}
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </AdminCard>
    </div>
  )
}
