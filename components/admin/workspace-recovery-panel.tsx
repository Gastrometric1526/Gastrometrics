"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { DatabaseBackup, RefreshCw, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { AdminCard } from "@/components/admin/ui"
import { useAdminTick } from "@/components/admin/live"
import { useLanguage } from "@/contexts/language-context"
import { formatDateTime } from "@/lib/date-format"
import { normalizeWorkspaceRecovery, remainingRecoveryTime, type WorkspaceRecoveryStatus } from "@/lib/admin/workspace-recovery"

export function WorkspaceRecoveryPanel({ userId, email, onBackups }: { userId: string; email: string; onBackups: () => void }) {
  const { t } = useLanguage()
  const tick = useAdminTick()
  const [status, setStatus] = useState<WorkspaceRecoveryStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [failure, setFailure] = useState<"owner" | "unavailable" | null>(null)
  const [receivedAt, setReceivedAt] = useState(0)
  const [now, setNow] = useState(0)
  const [confirming, setConfirming] = useState<string | null>(null)
  const [confirmEmail, setConfirmEmail] = useState("")
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<"success" | "uncertain" | null>(null)
  const request = useRef<AbortController | null>(null)
  const alive = useRef(false)
  const pending = useRef(false)

  const load = useCallback(async () => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setLoading(true)
    try {
      const response = await fetch("/api/admin/workspace-recovery?userId=" + encodeURIComponent(userId), { cache: "no-store", signal: controller.signal })
      if (controller.signal.aborted || !alive.current) return
      if (response.status === 401 || response.status === 403) {
        setStatus(null); setFailure("owner"); return
      }
      if (!response.ok) throw Error()
      const raw = await response.json()
      const next = normalizeWorkspaceRecovery(raw, userId, raw?.restoreEnabled === true)
      if (controller.signal.aborted || !alive.current) return
      if (!next) throw Error()
      setStatus(next)
      const received = performance.now()
      setReceivedAt(received); setNow(received); setFailure(null)
      setConfirming((id) => id === next.point?.id && next.state === "available" && next.restoreEnabled ? id : null)
    } catch {
      if (!controller.signal.aborted && alive.current) { setStatus(null); setFailure("unavailable"); setConfirming(null) }
    } finally {
      if (!controller.signal.aborted && alive.current) setLoading(false)
    }
  }, [userId])
  useEffect(() => {
    alive.current = true
    if (!pending.current) void load()
    return () => { alive.current = false; request.current?.abort() }
  }, [load, tick])
  useEffect(() => {
    const timer = window.setInterval(() => setNow(performance.now()), 1_000)
    return () => window.clearInterval(timer)
  }, [])

  const serverNow = status ? Date.parse(status.serverNow) + Math.max(0, now - receivedAt) : 0
  const point = status?.point
  const state = status?.state === "available" || status?.state === "conflict"
    ? point && Date.parse(point.expiresAt) <= serverNow ? "expired" : status.state
    : status?.state
  const canRestore = Boolean(state === "available" && point && status?.restoreEnabled && !loading && !failure && !busy)
  const matches = confirmEmail.trim().toLowerCase() === email.toLowerCase() && Boolean(email)
  const duration = (date: string) => {
    const time = remainingRecoveryTime(date, serverNow)
    return t("admin_workspace_recovery_countdown").replace("{days}", String(time.days)).replace("{hours}", String(time.hours)).replace("{minutes}", String(time.minutes))
  }
  async function restore() {
    if (!canRestore || !point || confirming !== point.id || !matches || pending.current) return
    pending.current = true
    setBusy(true); setResult(null)
    request.current?.abort()
    try {
      const response = await fetch("/api/admin/workspace-recovery", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "restore", userId, recoveryId: point.id, confirmEmail: confirmEmail.trim() }),
      })
      const body = await response.json()
      if (!response.ok || body?.ok !== true) throw Error()
      if (alive.current) setResult("success")
    } catch {
      if (alive.current) setResult("uncertain")
    } finally {
      pending.current = false
      if (alive.current) {
        setBusy(false); setConfirming(null); setConfirmEmail(""); setStatus(null); void load()
      }
    }
  }

  return (
    <AdminCard title={t("admin_workspace_recovery_title")} icon={DatabaseBackup} description={t("admin_workspace_recovery_desc")}
      actions={<Button variant="outline" size="sm" onClick={() => void load()} disabled={loading || busy}>
        <RefreshCw className="mr-1.5 h-4 w-4" aria-hidden />{t("admin_workspace_recovery_refresh")}
      </Button>}>
      <section data-testid="admin-workspace-recovery" className="space-y-3">
        {loading && !status && <p role="status" className="text-sm text-muted-foreground">{t("admin_accounts_applying")}</p>}
        {failure && <p role="status" className="text-sm text-muted-foreground">{t(failure === "owner" ? "admin_workspace_recovery_owner_only" : "admin_workspace_recovery_unavailable")}</p>}
        {state && <div className="rounded-lg border p-3 space-y-3">
          <p data-testid="admin-workspace-recovery-state" className="font-medium text-sm">{t(`admin_workspace_recovery_${state}`)}</p>
          {point && <dl className="grid gap-1 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <dt className="text-muted-foreground">{t("admin_workspace_recovery_created")}</dt><dd>{formatDateTime(point.createdAt)}</dd>
            <dt className="text-muted-foreground">{t("admin_workspace_recovery_expires")}</dt><dd>{formatDateTime(point.expiresAt)}</dd>
            {(state === "available" || state === "conflict") && <>
              <dt className="text-muted-foreground">{t("admin_workspace_recovery_remaining")}</dt>
              <dd className="tabular-nums font-medium" data-testid="admin-workspace-recovery-countdown">{duration(point.expiresAt)}</dd>
            </>}
            {point.restoredAt && <>
              <dt className="text-muted-foreground">{t("admin_workspace_recovery_restored_at")}</dt><dd>{formatDateTime(point.restoredAt)}</dd>
              {point.restoredByAdmin && <><dt className="text-muted-foreground">{t("admin_workspace_recovery_restored_by")}</dt><dd className="break-all">{point.restoredByAdmin}</dd></>}
            </>}
          </dl>}
          {state === "available" && <>
            {!status?.restoreEnabled && <p className="text-xs text-muted-foreground">{t("admin_workspace_recovery_paused")}</p>}
            {status?.restoreEnabled && (confirming !== point?.id ? <Button size="sm" variant="outline" disabled={!canRestore} onClick={() => { setConfirmEmail(""); setConfirming(point!.id); setResult(null) }}>
              <RotateCcw className="mr-1.5 h-4 w-4" aria-hidden />{t("admin_workspace_recovery_restore")}
            </Button> : <div className="space-y-2 border-t pt-3">
              <p className="text-sm">{t("admin_workspace_recovery_confirm").replace("{email}", email)}</p>
              <Label htmlFor="admin-recovery-confirm-email">{t("settings_delete_account_confirm_input_label").replace("{email}", email)}</Label>
              <Input id="admin-recovery-confirm-email" value={confirmEmail} onChange={(e) => setConfirmEmail(e.target.value)} autoComplete="off" disabled={busy} />
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" disabled={busy} onClick={() => { setConfirming(null); setConfirmEmail("") }}>{t("common_cancel")}</Button>
                <Button size="sm" disabled={!canRestore || !matches} onClick={() => void restore()}>{t(busy ? "admin_accounts_applying" : "admin_workspace_recovery_restore")}</Button>
              </div>
            </div>)}
          </>}
          {state === "conflict" && <p className="text-xs text-muted-foreground">{t("admin_workspace_recovery_conflict_desc")}</p>}
        </div>}
        {result && <p role="status" className="text-sm">{t(result === "success" ? "admin_workspace_recovery_success" : "admin_workspace_recovery_uncertain")}</p>}
        {status?.accountDeletion && <div className="rounded-lg border border-warning/40 p-3 space-y-1">
          <p className="font-medium text-sm">{t("admin_workspace_recovery_account_deletion")}</p>
          <p className="text-xs text-muted-foreground">{t("admin_workspace_recovery_account_deletion_desc")
            .replace("{requested}", formatDateTime(status.accountDeletion.requestedAt))
            .replace("{purge}", formatDateTime(status.accountDeletion.purgeAt))}</p>
          <p className="tabular-nums text-sm">{duration(status.accountDeletion.purgeAt)}</p>
        </div>}
        <div className="border-t pt-3 space-y-2">
          <p className="text-xs text-muted-foreground">{t("admin_workspace_recovery_historical")}</p>
          <Button size="sm" variant="ghost" onClick={onBackups}>{t("admin_backups_tab")}</Button>
        </div>
      </section>
    </AdminCard>
  )
}
