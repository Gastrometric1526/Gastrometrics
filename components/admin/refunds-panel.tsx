"use client"

/**
 * /admin → Números → Dinero → «Reembolsos y cancelaciones» (docs/457). Cada solicitud muestra la
 * cuenta, el plan, el cobro, el motivo, lo que dice la política y su estado; el dueño aprueba
 * completa, parcial, crédito o rechaza (aprobación manual, como pidió el dueño).
 */
import { useState } from "react"
import { Undo2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/contexts/language-context"
import { useToast } from "@/hooks/use-toast"
import { useConfirmDialog } from "@/components/confirm-dialog"
import { getPlanBySlug } from "@/lib/plans"
import { formatDate, formatDateTime } from "@/lib/date-format"
import { hasVerifiedRefundContract, parseRefundKind } from "@/lib/refund-policy"
import type { RefundRow } from "@/lib/services/refunds"
import type { RefundSummary } from "@/lib/admin/refunds"
import { AdminCard, KpiCard, KpiGrid, LoadingBlock, StatusPill, formatMoney, useAdminData } from "@/components/admin/ui"
import { AccountLink } from "@/components/admin/account-link"

type Resp = { ok: boolean; ready: boolean; rows: RefundRow[]; summary: RefundSummary; canResolve: boolean; moneyEnabled?:boolean }

const STATUS_PILL: Record<string, "ok" | "warn" | "bad" | "unknown"> = { pending: "warn", refunded_full: "ok", refunded_partial: "ok", credited: "ok", rejected: "unknown" }

export function RefundsPanel() {
  const { t } = useLanguage()
  const { toast } = useToast()
  const [confirm, confirmDialog] = useConfirmDialog()
  const { data, loading, reload } = useAdminData<Resp>("/api/admin/refunds")
  const [amounts,setAmounts]=useState<Record<string,string>>({})
  const [busy, setBusy] = useState<string | null>(null)

  const reject = async (row: RefundRow) => {
    if (!hasVerifiedRefundContract(row)) return
    const msg = t("admin_refund_confirm_reject").replace("{email}", row.email || "—")
    if (!(await confirm(msg))) return
    setBusy(row.id)
    const res = await fetch("/api/admin/refunds", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: row.id, action: "reject" }) }).catch(() => null)
    const j = await res?.json().catch(() => null)
    setBusy(null)
    if (!res?.ok || !j?.ok) {
      toast({ title: t("admin_refund_error"), description: j?.error, variant: "destructive" })
      return
    }
    toast({ title: t("admin_refund_done") })
    reload(true)
  }

  const execute = async(row:RefundRow,action:"full"|"partial"|"credit")=>{
    const amount=action==="full"?row.amount_cents:Math.round(Number(amounts[row.id])*100)
    if(!Number.isSafeInteger(amount)||amount<=0||amount>row.amount_cents){toast({title:t("admin_refund_amount_invalid"),variant:"destructive"});return}
    if(!(await confirm(t("admin_refund_confirm_verified").replace("{email}",row.email||"—").replace("{amount}",formatMoney(amount,row.currency)))))return
    setBusy(row.id)
    const res=await fetch("/api/admin/refunds",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:row.id,action,amountCents:amount})}).catch(()=>null)
    const j=await res?.json().catch(()=>null)
    setBusy(null)
    if(!res?.ok||!j?.ok){toast({title:t("admin_refund_error"),description:j?.error,variant:"destructive"});return}
    toast({title:t("admin_refund_done")});reload(true)
  }

  const s = data?.summary
  return (
    <AdminCard title={t("admin_refunds_title")} icon={Undo2} help={t("admin_refunds_help")}>
      {confirmDialog}
      {loading && !data ? (
        <LoadingBlock rows={3} />
      ) : data && !data.ready ? (
        <p className="text-sm text-muted-foreground">{t("admin_refunds_not_ready")}</p>
      ) : (
        <div className="space-y-4">
          {!data?.moneyEnabled && <p role="status" className="rounded-md border border-border p-3 text-sm text-muted-foreground">{t("admin_refund_money_paused")}</p>}
          <KpiGrid cols={4}>
            <KpiCard label={t("admin_refunds_pending")} value={String(s?.pending ?? 0)} sub={s ? formatMoney(s.pendingCents) : undefined} tone={s && s.pending > 0 ? "warn" : "default"} />
            <KpiCard label={t("admin_refunds_refunded")} value={formatMoney(s?.refundedCents ?? 0)} help={t("admin_refunds_refunded_help")} />
            <KpiCard label={t("admin_refunds_credited")} value={formatMoney(s?.creditedCents ?? 0)} />
            <KpiCard label={t("admin_refunds_resolved")} value={String(s?.resolved ?? 0)} />
          </KpiGrid>
          {(data?.rows ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("admin_refunds_empty")}</p>
          ) : (
            <ul className="space-y-3">
              {(data?.rows ?? []).map((row) => (
                <li key={row.id} className="rounded-lg border border-border p-3 text-sm space-y-2" data-testid="refund-row">
                  <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <p className="font-medium text-foreground break-words">
                        <AccountLink userId={row.account_id} email={row.email}>{row.email || "—"}</AccountLink>
                      </p>
                      <p className="text-muted-foreground">
                        {getPlanBySlug(row.plan_slug || "")?.name ?? row.plan_slug ?? "—"}
                        {row.billing_interval === "year" ? ` · ${t("billing_yearly")}` : ""} · {formatMoney(row.amount_cents, row.currency)} · {t("admin_refund_paid_on").replace("{date}", row.paid_at ? formatDate(row.paid_at) : "—")}
                      </p>
                    </div>
                    <StatusPill status={Object.prototype.hasOwnProperty.call(STATUS_PILL, row.status) ? STATUS_PILL[row.status] : "unknown"} label={Object.prototype.hasOwnProperty.call(STATUS_PILL, row.status) ? t(`admin_refund_status_${row.status}`) : t("admin_refund_legacy_review")} />
                  </div>
                  <p className="text-foreground">
                    {parseRefundKind(row.kind) ? t(`refund_kind_${row.kind}`) : String(row.kind || "—")}
                    {row.reason ? ` — ${row.reason}` : ""}
                  </p>
                  <p className="text-muted-foreground">
                    {row.eligible === null || typeof row.eligible !== "boolean" ? t("admin_refund_legacy_review") : row.eligible ? t("admin_refund_policy_yes").replace("{amount}", formatMoney(row.refundable_cents, row.currency)) : t("admin_refund_policy_no")}
                    {row.first_payment ? ` · ${t("admin_refund_first_payment")}` : ""} · {t("admin_refund_requested").replace("{date}", formatDateTime(row.created_at))}
                  </p>
                  {(row.invoice_id || row.stripe_refund_id) && (
                    <p className="text-xs text-muted-foreground break-all">
                      Stripe: {row.invoice_id}
                      {row.stripe_refund_id ? ` · ${row.stripe_refund_id}` : ""}
                    </p>
                  )}
                  {row.status !== "pending" && (
                    <p className="text-xs text-muted-foreground">
                      {t("admin_refund_resolved_by").replace("{name}", row.resolved_by || "—").replace("{date}", row.resolved_at ? formatDateTime(row.resolved_at) : "—")}
                      {row.refunded_cents > 0 ? ` · ${formatMoney(row.refunded_cents, row.currency)}` : ""}
                      {row.credit_cents > 0 ? ` · ${t("admin_refunds_credited")}: ${formatMoney(row.credit_cents, row.currency)}` : ""}
                    </p>
                  )}
                  {row.status === "pending" && !hasVerifiedRefundContract(row) && (
                    <p className="text-xs text-muted-foreground">{t("admin_refund_legacy_review")}</p>
                  )}
                  {row.status==="pending" && data?.canResolve && data.moneyEnabled && hasVerifiedRefundContract(row) && row.currency==="usd" && <div className="flex flex-wrap gap-2">
                    <Button size="sm" disabled={busy===row.id} onClick={()=>void execute(row,"full")}>{t("admin_refund_full")}</Button>
                    <input className="border rounded px-2 w-28 bg-background" type="number" step="0.01" min="0.01" aria-label={t("admin_refund_amount")} value={amounts[row.id]||""} onChange={e=>setAmounts(old=>({...old,[row.id]:e.target.value}))}/>
                    <Button size="sm" variant="outline" disabled={busy===row.id} onClick={()=>void execute(row,"partial")}>{t("admin_refund_partial")}</Button>
                    <Button size="sm" variant="outline" disabled={busy===row.id} onClick={()=>void execute(row,"credit")}>{t("admin_refund_credit")}</Button>
                  </div>}
                  {row.status === "pending" && data?.canResolve && hasVerifiedRefundContract(row) && (
                    <Button size="sm" variant="outline" disabled={busy === row.id} onClick={() => reject(row)}>
                      {t("admin_refund_reject")}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </AdminCard>
  )
}
