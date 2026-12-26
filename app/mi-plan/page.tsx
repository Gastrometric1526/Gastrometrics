"use client"

import { RefundRequestCard } from "@/components/refund-request-card"
import { useEffect, useState } from "react"
import { RestoreContentRequest } from "@/components/account-recovery-cards"
import { InfoHint } from "@/components/info-hint"
import Link from "next/link"
import { ArrowLeft, Settings2, Building2, AlertTriangle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Sidebar } from "@/components/sidebar"
import { AuthGuard } from "@/components/auth-guard"
import { PlansGrid } from "@/components/plans-grid"
import { MiPlanTour } from "@/components/page-tours"
import { PlanTimelineCard } from "@/components/plan-timeline-card"
import { ReferralSection, type ReferralOverview } from "@/components/referral-section"
import { CancelSubscriptionCard } from "@/components/cancel-subscription-card"
import { lastPaymentFailed } from "@/lib/payment-notice"
import { AccountDangerZone } from "@/components/account-danger-zone"
import { useAuth } from "@/contexts/auth-context"
import { useLanguage } from "@/contexts/language-context"
import { useToast } from "@/hooks/use-toast"
import { useAllBusinesses } from "@/lib/storage/businesses"
import { getPlanBySlug } from "@/lib/plans"
import { useCurrentPlanSlug, setCurrentPlanSlug, getMaxBusinesses } from "@/lib/plan-access"
import { formatDate } from "@/lib/date-format"

// Página de plan dentro del dashboard — antes, "Plan: X" en el sidebar y el CTA de
// las pantallas bloqueadas por plan (components/feature-locked.tsx) mandaban a /planes,
// la página pública de marketing (sin Sidebar, con el nav de /about, /contacto...).
// Para un usuario que YA tiene cuenta y solo quiere cambiar de plan, eso significaba
// salir por completo del dashboard para volver a entrar después — la grilla de planes
// es la misma (components/plans-grid.tsx), pero esta vive dentro del shell de la app.
export default function MiPlanPage() {
  const { t, language } = useLanguage()
  const { toast } = useToast()
  const [hasStripeCustomer, setHasStripeCustomer] = useState(false)
  const [isOpeningPortal, setIsOpeningPortal] = useState(false)
  // "Cancelando, termina el [fecha]" — ver app/api/webhooks/stripe/route.ts
  // (customer.subscription.updated) y supabase/migrations/0023_plan_cancellation_status.sql.
  const [cancelAtPeriodEnd, setCancelAtPeriodEnd] = useState(false)
  const [currentPeriodEnd, setCurrentPeriodEnd] = useState<string | null>(null)
  // Vencimiento de un plan asignado a mano desde /admin (docs/116) — distinto de
  // cancelAtPeriodEnd de arriba, que es solo para una suscripción REAL de Stripe.
  const [planExpiresAt, setPlanExpiresAt] = useState<string | null>(null)
  const [isCancellingExpiring, setIsCancellingExpiring] = useState(false)
  const [isKeeping, setIsKeeping] = useState(false)
  // Tu plan + Regala un mes, gana un mes (docs/180/181): una sola llamada para los dos.
  const [referral, setReferral] = useState<ReferralOverview | null>(null)
  const [referralFailed, setReferralFailed] = useState(false)

  useEffect(() => {
    fetch("/api/referral/me")
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((json: ReferralOverview) => {
        setReferral(json)
        // /invita y el atajo del menú llegan con #invita: la sección aparece después de
        // cargar, así que el salto del navegador no la alcanza; se hace aquí.
        if (window.location.hash === "#invita") {
          requestAnimationFrame(() => document.getElementById("invita")?.scrollIntoView({ behavior: "smooth", block: "start" }))
        }
      })
      .catch(() => setReferralFailed(true))
  }, [])

  // Barra de uso (docs/04 del paquete de diseño: "plan actual, barras de uso...").
  // Solo negocios — es el único de los tres (negocios/usuarios/recetas) con un tope
  // real y de verdad exigido: lib/plan-access.ts getMaxBusinesses() SÍ se usa para
  // bloquear la creación de un negocio nuevo (ver components/add-business-dialog.tsx).
  // Desde docs/133 plan.maxUsers SÍ se aplica (cuenta al dueño: el tope de invitaciones
  // es maxUsers − 1 + asientos extra, ver getTeamInviteLimit en lib/plans.ts). No se
  // agregó una barra de usuarios acá: el conteo de miembros vive en /equipo, que ya lo
  // muestra contra ese mismo tope. Recetas nunca tuvo tope en ningún plan.
  const { user } = useAuth()
  const businesses = useAllBusinesses().filter(b => b.ownerId === user?.id)
  const currentPlanSlug = useCurrentPlanSlug()
  const currentPlan = getPlanBySlug(currentPlanSlug)
  // Suma lo que /admin le haya cedido de más a esta cuenta (ver lib/plan-overrides.ts)
  // — currentPlan.maxBusinesses por sí solo ignoraría ese extra.
  const maxBusinesses = getMaxBusinesses()

  // El botón de Portal de Cliente solo aparece para quien ya completó un pago real por
  // Stripe Checkout — alguien en el plan Foodie gratis nunca tiene un customer id de
  // Stripe. Antes esto se leía de localStorage("stripe_customer_id"), un valor que
  // cualquiera podía editar y que además no se limpiaba al cerrar sesión (dos personas
  // en la misma computadora podían terminar viendo el portal de la otra) — ver docs/61.
  // Ahora GET /api/stripe/portal responde solo sí/no según la sesión real, sin exponer
  // el id.
  useEffect(() => {
    fetch("/api/stripe/portal")
      .then((res) => res.json())
      .then((data) => {
        setHasStripeCustomer(Boolean(data?.hasStripeCustomer))
        setCancelAtPeriodEnd(Boolean(data?.cancelAtPeriodEnd))
        setCurrentPeriodEnd(data?.currentPeriodEnd ?? null)
        setPlanExpiresAt(data?.planExpiresAt ?? null)
      })
      .catch(() => setHasStripeCustomer(false))
  }, [])

  const handleCancelExpiringPlan = async () => {
    setIsCancellingExpiring(true)
    try {
      const res = await fetch("/api/plan/set-free", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planSlug: "foodie" }),
      })
      const result = await res.json().catch(() => null)
      if (!res.ok || !result?.planSlug) {
        toast({
          title: t("planes_downgrade_error_title"),
          description: t("planes_downgrade_error_desc"),
          variant: "destructive",
        })
        return
      }
      setCurrentPlanSlug(result.planSlug)
      setPlanExpiresAt(null)
      toast({
        title: t("mi_plan_expiring_cancel_success_title"),
        description: t("mi_plan_expiring_cancel_success_desc"),
      })
    } finally {
      setIsCancellingExpiring(false)
    }
  }

  // «Mantener mi suscripción» (docs/236): deshace la cancelación de la misma suscripción.
  const handleKeepSubscription = async () => {
    setIsKeeping(true)
    try {
      const res = await fetch("/api/plan/reactivate", { method: "POST" })
      if (!res.ok) throw new Error()
      setCancelAtPeriodEnd(false)
      toast({
        title: t("mi_plan_keep_done_title"),
        description: currentPeriodEnd ? t("mi_plan_keep_done_desc").replace("{date}", formatDate(currentPeriodEnd)) : t("mi_plan_keep_done_desc_no_date"),
      })
      fetch("/api/referral/me")
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => json && setReferral(json))
        .catch(() => {})
    } catch {
      toast({ title: t("mi_plan_keep_error"), variant: "destructive" })
    } finally {
      setIsKeeping(false)
    }
  }

  const handleManageSubscription = async () => {
    setIsOpeningPortal(true)
    try {
      const res = await fetch("/api/stripe/portal", { method: "POST" })
      const data = await res.json()
      if (!res.ok || !data.url) {
        toast({
          title: t("mi_plan_portal_error_title"),
          description: t("mi_plan_portal_error_desc"),
          variant: "destructive",
        })
        setIsOpeningPortal(false)
        return
      }
      window.location.href = data.url
    } catch {
      toast({
        title: t("mi_plan_portal_error_title"),
        description: t("mi_plan_portal_error_desc"),
        variant: "destructive",
      })
      setIsOpeningPortal(false)
    }
  }

  return (
    <AuthGuard>
      <div className="flex min-h-screen bg-background">
        <Sidebar />
        <div className="flex-1 min-w-0 p-4 md:p-6 lg:p-8">
          <div className="max-w-7xl mx-auto space-y-8">
            <MiPlanTour hasManageButton={hasStripeCustomer} />
            <div className="flex items-center justify-between gap-2 md:gap-4 flex-wrap">
              <div className="flex flex-col items-start sm:flex-row sm:items-center gap-2 md:gap-4">
                <Link href="/dashboard">
                  <Button variant="ghost" size="sm" className="gap-2">
                    <ArrowLeft className="h-4 w-4" />
                    <span className="hidden sm:inline">{t("mi_plan_back_to_dashboard")}</span>
                    <span className="sm:hidden">{t("common_back")}</span>
                  </Button>
                </Link>
                <div data-tour="miplan-header">
                  <div className="flex items-center gap-2">
                    <h1 className="text-2xl md:text-3xl font-semibold tracking-[-0.03em] text-foreground">{t("mi_plan_title")}</h1>
                    <InfoHint about={t("mi_plan_title")}>{t("mi_plan_subtitle")}</InfoHint>
                  </div>
                </div>
              </div>
              {hasStripeCustomer && (
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  onClick={handleManageSubscription}
                  disabled={isOpeningPortal}
                  data-tour="miplan-manage"
                >
                  <Settings2 className="h-4 w-4" />
                  {isOpeningPortal ? t("mi_plan_portal_opening") : t("mi_plan_manage_subscription")}
                </Button>
              )}
            </div>

            {cancelAtPeriodEnd && (
              <div className="flex flex-col gap-3 rounded-lg border border-warning/40 bg-warning-soft p-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="h-5 w-5 text-warning shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium text-foreground">{t("mi_plan_cancelling_title")}</p>
                    <p className="text-sm text-text-3">
                      {currentPeriodEnd
                        ? t("mi_plan_cancelling_desc").replace(
                            "{date}",
                            formatDate(currentPeriodEnd),
                          )
                        : t("mi_plan_cancelling_desc_no_date")}
                    </p>
                  </div>
                </div>
                <Button size="sm" className="shrink-0 sm:ml-8" onClick={handleKeepSubscription} disabled={isKeeping}>
                  {t("mi_plan_keep_subscription")}
                </Button>
              </div>
            )}

            {/* Último cobro rechazado (docs/236): el plan sigue mientras Stripe reintenta. */}
            {referral?.timeline.kind === "paid" && lastPaymentFailed(referral.payments) && (
              <div className="flex flex-col gap-3 rounded-lg border border-destructive/40 bg-danger-soft p-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium text-foreground">{t("mi_plan_past_due_title")}</p>
                    <p className="text-sm text-text-3">{t("mi_plan_past_due_desc")}</p>
                  </div>
                </div>
                {hasStripeCustomer && (
                  <Button size="sm" className="shrink-0 sm:ml-8" onClick={handleManageSubscription} disabled={isOpeningPortal}>
                    {t("mi_plan_past_due_button")}
                  </Button>
                )}
              </div>
            )}

            {planExpiresAt && (
              <div className="flex flex-col gap-3 rounded-lg border border-warning/40 bg-warning-soft p-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="h-5 w-5 text-warning shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium text-foreground">
                      {t("mi_plan_expiring_title").replace("{plan}", currentPlan.name)}
                    </p>
                    <p className="text-sm text-text-3">
                      {t("mi_plan_expiring_desc").replace(
                        "{date}",
                        formatDate(planExpiresAt),
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex gap-2 shrink-0 sm:pl-8">
                  <a href="#planes-grid">
                    <Button size="sm" variant="default">
                      {t("mi_plan_expiring_add_payment")}
                    </Button>
                  </a>
                  <Button size="sm" variant="outline" onClick={handleCancelExpiringPlan} disabled={isCancellingExpiring}>
                    {t("mi_plan_expiring_cancel")}
                  </Button>
                </div>
              </div>
            )}

            {/* Tu plan (docs/180) y uso, lado a lado en pantallas anchas. */}
            <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] items-start max-w-5xl">
              {referral?.timeline ? (
                <PlanTimelineCard planSlug={referral.planSlug} timeline={referral.timeline} bankDays={referral.bankDays} payments={referral.payments} />
              ) : (
                <div />
              )}

            {/* Barra de uso — solo negocios, ver nota junto a useAllBusinesses() arriba. */}
            <div className="border border-hairline rounded-lg p-4 space-y-2">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-text-4" />
                <p className="text-[10.5px] font-semibold text-text-4">
                  {t("mi_plan_usage_businesses_label")}
                </p>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-lg font-semibold text-foreground tabular-nums">
                  {maxBusinesses === 0 ? businesses.length : `${businesses.length} / ${maxBusinesses}`}
                </span>
              </div>
              {maxBusinesses === 0 ? <p className="text-xs text-text-3">{t("addbiz_paid_required_desc")}</p> : <div className="relative h-1.5 w-full rounded-full bg-secondary overflow-hidden">
                <div
                  className={`absolute inset-y-0 left-0 rounded-full ${
                    businesses.length >= maxBusinesses ? "bg-warning" : "bg-primary"
                  }`}
                  style={{ width: `${Math.min(100, (businesses.length / Math.max(1, maxBusinesses)) * 100)}%` }}
                />
              </div>}
            </div>

            </div>

            {/* Invitar y cambiar de plan, en la misma página (docs/181). */}
            <div className="max-w-3xl border-t border-hairline pt-8">
              <ReferralSection data={referral} failed={referralFailed} />
            </div>

            <div id="planes-grid" data-tour="miplan-grid" className="border-t border-hairline pt-8 space-y-4">
              <h2 className="text-xl md:text-2xl font-semibold tracking-[-0.02em] text-foreground">{t("mi_plan_change_title")}</h2>
              <PlansGrid freeRedirectTo="/mi-plan" />
            </div>

            {/* Tu cuenta (docs/182): cancelar la suscripción, borrar el contenido o eliminar la cuenta. */}
            <div id="cuenta" data-tour="miplan-account" className="max-w-3xl border-t border-hairline pt-8 space-y-4 scroll-mt-24">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-xl md:text-2xl font-semibold tracking-[-0.02em] text-foreground">{t("mi_plan_account_title")}</h2>
                  <InfoHint about={t("mi_plan_account_title")}>{t("mi_plan_account_desc")}</InfoHint>
                </div>
              </div>
              {referral?.timeline.kind === "paid" && !cancelAtPeriodEnd && (
                <CancelSubscriptionCard
                  planName={currentPlan.name}
                  periodEnd={referral.timeline.nextChargeAt}
                  onCancelled={() => {
                    setCancelAtPeriodEnd(true)
                    setCurrentPeriodEnd(referral.timeline.kind === "paid" ? referral.timeline.nextChargeAt : null)
                  }}
                />
              )}
              {/* Garantía de 14 días y cobros por error (docs/457). */}
              <RefundRequestCard />
              {/* ¿Borraste tu contenido por error? Pide un respaldo (docs/285). */}
              <RestoreContentRequest />
              <AccountDangerZone />
            </div>
          </div>
        </div>
      </div>
    </AuthGuard>
  )
}
