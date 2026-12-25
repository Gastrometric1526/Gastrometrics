"use client"

import { useEffect, useState } from "react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { useAuth } from "@/contexts/auth-context"
import { useLanguage } from "@/contexts/language-context"
import { getPlanBySlug } from "@/lib/plans"
import { diffPlanCapabilities } from "@/lib/plan-capabilities"
import { EMAIL_DATE_LOCALES, normalizeEmailLang } from "@/lib/i18n/email-labels"
import { planTourPendingKey, planTourId } from "@/lib/plan-tour"
import { formatDate as formatDMY } from "@/lib/date-format"
import { attentionClosed, claimAttention } from "@/lib/attention"

interface PlanChangeNotice {
  fromPlanSlug: string
  toPlanSlug: string
  amountCents: number | null
  nextChargeAt: string | null
  expiresAt: string | null
  source: string | null
  changedAt: string | null
}

function formatUsd(cents: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100)
}

/**
 * Popup de "tu plan cambió" que aparece una sola vez en el dashboard, la primera vez
 * que carga después de un cambio real de plan — ya sea de verdad por Stripe (pago
 * propio o desde el Portal de Cliente) o asignado a mano desde /admin (docs/89). El
 * mismo cambio también se manda por correo (lib/services/notify-billing.ts) — este
 * componente es la mitad "en la app" de ese mismo aviso, no un sistema aparte.
 */
export function PlanChangeNoticeDialog() {
  const { isLoggedIn, user } = useAuth()
  return isLoggedIn && user ? <AccountPlanChangeNoticeDialog key={user.id} ownerId={user.id} /> : null
}

function AccountPlanChangeNoticeDialog({ ownerId }: { ownerId: string }) {
  const { t, language } = useLanguage()
  const [notice, setNotice] = useState<PlanChangeNotice | null>(null)

  const [open, setOpen] = useState(false)

  // Espera su turno: nunca encima de otra ventana ni pegada a la anterior (docs/436).
  useEffect(() => {
    if (!notice || open) return
    let timer: ReturnType<typeof setTimeout>
    const tryOpen = () => {
      if (claimAttention("important") === "granted") setOpen(true)
      else timer = setTimeout(tryOpen, 3000)
    }
    timer = setTimeout(tryOpen, 600)
    return () => clearTimeout(timer)
  }, [notice, open])

  useEffect(() => {
    let cancelled = false
    const load = () =>
      fetch("/api/plan/change-notice")
        .then((res) => res.json())
        .then((data) => {
          if (!cancelled && data?.notice) setNotice(data.notice)
        })
        .catch(() => {})
    load()
    // El programa de fundadoras cambia el plan con la app abierta (docs/158): se vuelve a consultar.
    window.addEventListener("gm:plan-notice-refresh", load)
    return () => {
      cancelled = true
      window.removeEventListener("gm:plan-notice-refresh", load)
    }
  }, [ownerId])

  if (!notice || !open) return null

  const fromPlan = getPlanBySlug(notice.fromPlanSlug)
  const toPlan = getPlanBySlug(notice.toPlanSlug)
  // Qué gana, qué pierde y qué incluye ahora (docs/139) — misma lista que el correo.
  const diff = diffPlanCapabilities(notice.fromPlanSlug, notice.toPlanSlug, language)
  const isExpired = notice.source === "expired"
  const locale = EMAIL_DATE_LOCALES[normalizeEmailLang(language)]
  const formatDate = (iso: string) => formatDMY(iso)

  const handleClose = (withTour: boolean) => {
    // El recorrido del plan nuevo (components/plan-tour.tsx, docs/157) sale solo si la persona
    // lo pide aquí (docs/436): antes empezaba solo al cerrar el aviso. La petición
    // queda guardada exclusivamente para la cuenta que la hizo.
    if (withTour) try {
      localStorage.setItem(
        planTourPendingKey(ownerId),
        JSON.stringify({
          ownerId,
          requestedAt: Date.now(),
          id: planTourId(notice.fromPlanSlug, notice.toPlanSlug, notice.changedAt),
          from: notice.fromPlanSlug,
          to: notice.toPlanSlug,
        }),
      )
    } catch {
      /* sin almacenamiento: no hay tutorial, el aviso igual se cierra */
    }
    if (withTour) window.dispatchEvent(new CustomEvent("gm:plan-tour", { detail: { ownerId } }))
    attentionClosed(false)
    setOpen(false)
    setNotice(null)
    fetch("/api/plan/change-notice", { method: "POST" }).catch(() => {})
  }

  return (
    <AlertDialog open onOpenChange={(open) => !open && handleClose(false)}>
      <AlertDialogContent className="max-h-[90vh] overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle>{t("plan_change_notice_title")}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-3 text-sm">
              <div className="flex items-center gap-2 text-base font-semibold text-foreground">
                <span>{fromPlan.name}</span>
                <span aria-hidden="true">&rarr;</span>
                <span>{toPlan.name}</span>
              </div>
              {isExpired ? (
                <p className="rounded-md border p-3 text-foreground">{t("plan_change_notice_expired")}</p>
              ) : (
                <>
                <div className="flex items-center justify-between rounded-md border p-3">
                  <span className="text-muted-foreground">{t("plan_change_notice_charged_label")}</span>
                  <span className="font-medium text-foreground">
                    {notice.amountCents != null ? formatUsd(notice.amountCents) : t("plan_change_notice_no_charge")}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-md border p-3">
                  <span className="text-muted-foreground">
                    {notice.expiresAt ? t("plan_change_notice_expires_label") : t("plan_change_notice_next_charge_label")}
                  </span>
                  <span className="font-medium text-foreground">
                    {notice.expiresAt
                      ? formatDate(notice.expiresAt)
                      : notice.nextChargeAt
                        ? formatDate(notice.nextChargeAt)
                        : t("plan_change_notice_no_expiry")}
                  </span>
                </div>
                </>
              )}
              {diff.gained.length > 0 && (
                <div>
                  <p className="mb-1 text-xs font-semibold text-success">{t("plan_change_notice_gained")}</p>
                  <ul className="space-y-1">
                    {diff.gained.map((item) => (
                      <li key={item} className="flex gap-2 text-foreground">
                        <span aria-hidden="true" className="font-bold text-success">+</span>
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {diff.lost.length > 0 && (
                <div>
                  <p className="mb-1 text-xs font-semibold text-destructive">{t("plan_change_notice_lost")}</p>
                  <ul className="space-y-1">
                    {diff.lost.map((item) => (
                      <li key={item} className="flex gap-2 text-foreground">
                        <span aria-hidden="true" className="font-bold text-destructive">−</span>
                        {item}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 rounded-md bg-muted/60 p-2 text-xs text-muted-foreground">{t("plan_change_notice_data_kept")}</p>
                </div>
              )}
              <div>
                <p className="mb-1 text-xs font-semibold text-muted-foreground">{t("plan_change_notice_now")}</p>
                <ul className="space-y-1">
                  {diff.now.map((item) => (
                    <li key={item} className="flex gap-2 text-foreground">
                      <span aria-hidden="true" className="text-muted-foreground">·</span>
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("plan_change_notice_close")}</AlertDialogCancel>
          <AlertDialogAction onClick={() => handleClose(true)}>{t("plan_change_notice_tour")}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
