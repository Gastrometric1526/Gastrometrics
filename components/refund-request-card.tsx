"use client"

/**
 * Mi Plan → Tu cuenta → «Garantía de devolución» (docs/457). Con el primer pago dentro de 14 días,
 * un botón pide la devolución completa; en cualquier momento se puede avisar de un cobro por
 * error. Siempre lo resuelve el dueño a mano; aquí se ve el estado.
 */
import { useEffect, useState } from "react"
import { Undo2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { useLanguage } from "@/contexts/language-context"
import { formatDate } from "@/lib/date-format"
import type { RefundState } from "@/lib/services/refunds"
import type { RefundKind } from "@/lib/refund-policy"

const OTHER_KINDS: RefundKind[] = ["accidental_renewal", "duplicate", "service", "other"]

export function RefundRequestCard() {
  const { t } = useLanguage()
  const [state, setState] = useState<RefundState | null>(null)
  const [kind, setKind] = useState<RefundKind | null>(null)
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const unavailable: RefundState = { ready: false, guaranteeAvailable: false, guaranteeUntil: null, hasCharge: false, request: null }
  const load = () =>
    fetch("/api/billing/refund-request")
      .then((r) => (r.ok ? r.json() : unavailable))
      .then((j) => setState(j ?? unavailable))
      .catch(() => setState(unavailable))
  useEffect(() => {
    void load()
  }, [])

  if (!state) return null
  if (!state.ready) return (
    <div className="space-y-2 rounded-lg border border-border p-4" data-testid="refund-request-unavailable">
      <p className="text-sm font-semibold">{t("refund_request_title")}</p>
      <p className="text-sm text-muted-foreground">{t("refund_request_unavailable")}</p>
      <a className="text-sm text-primary underline" href="/contacto">{t("refund_request_support")}</a>
    </div>
  )
  if (!state.hasCharge && !state.request) return null
  const pending = state.request?.status === "pending"

  const send = async (k: RefundKind) => {
    setBusy(true)
    setError(null)
    const res = await fetch("/api/billing/refund-request", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: k, reason }) }).catch(() => null)
    setBusy(false)
    if (!res?.ok) {
      setError(t("refund_request_error"))
      return
    }
    setKind(null)
    setReason("")
    void load()
  }

  return (
    <div className="space-y-3 rounded-lg border border-border p-4" data-testid="refund-request">
      <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <Undo2 className="h-4 w-4 text-primary" />
        {t("refund_request_title")}
      </p>
      {!state.moneyEnabled && <p className="text-sm text-muted-foreground">{t("refund_request_processing_paused")} <a className="text-primary underline" href="/contacto">{t("refund_request_support")}</a></p>}
      {state.request && (
        <p className={`text-sm ${pending ? "text-foreground" : "text-muted-foreground"}`}>
          {["pending", "refunded_full", "refunded_partial", "credited", "rejected"].includes(state.request.status) ? t(`refund_request_status_${state.request.status}`).replace("{date}", formatDate(state.request.created_at)) : t("refund_request_status_unverified")}
        </p>
      )}
      {!pending && (
        <>
          {state.guaranteeAvailable && state.guaranteeUntil && (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">{t("refund_request_guarantee_desc").replace("{date}", formatDate(state.guaranteeUntil))}</p>
              {kind !== "guarantee" ? (
                <Button variant="outline" size="sm" onClick={() => setKind("guarantee")}>
                  {t("refund_request_guarantee_button")}
                </Button>
              ) : null}
            </div>
          )}
          {kind === null && state.hasCharge && (
            <div className="flex flex-wrap gap-2">
              {OTHER_KINDS.map((k) => (
                <Button key={k} variant="ghost" size="sm" onClick={() => setKind(k)}>
                  {t(`refund_kind_${k}`)}
                </Button>
              ))}
            </div>
          )}
          {kind && (
            <div className="space-y-2">
              <Label htmlFor="refund-reason">{t("refund_request_reason_label").replace("{kind}", t(`refund_kind_${kind}`))}</Label>
              <Textarea id="refund-reason" rows={2} maxLength={2000} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("refund_request_reason_placeholder")} />
              {error && <p className="text-sm text-destructive">{error}</p>}
              <div className="flex flex-col-reverse gap-2 sm:flex-row">
                <Button variant="ghost" size="sm" onClick={() => setKind(null)} disabled={busy}>
                  {t("common_cancel")}
                </Button>
                <Button size="sm" onClick={() => send(kind)} disabled={busy}>
                  {t("refund_request_send")}
                </Button>
              </div>
            </div>
          )}
          <p className="text-xs text-muted-foreground">{t("planes_guarantee_after")}</p>
        </>
      )}
    </div>
  )
}
