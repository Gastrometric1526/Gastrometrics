"use client"

import { SCANNER_RELEASE_READY } from "@/lib/scanner-publication"
import { scannerPlanCopy } from "@/lib/i18n/scanner-release-copy"
import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { getPlanBySlug, getLocalizedPlans } from "@/lib/plans"
import { BillingIntervalToggle, PlanPrice } from "@/components/plan-price"
import type { BillingInterval } from "@/lib/billing-interval"
import { useAuth } from "@/contexts/auth-context"
import { useLanguage } from "@/contexts/language-context"
import { useCurrentPlanSlug, setCurrentPlanSlug } from "@/lib/plan-access"
import { useToast } from "@/hooks/use-toast"
import { trackEvent } from "@/lib/analytics/track-event"
import { Check, X } from "lucide-react"

// Grilla de planes compartida entre /planes (pública, para visitantes sin sesión) y
// /mi-plan (dentro del dashboard, para quien ya tiene cuenta) — mismo contenido, solo
// cambia a dónde vuelve un plan gratis aplicado directo. Ver docs/38.
interface PlansGridProps {
  freeRedirectTo?: string
}

// Botón de cada plan (docs/410): con 5 columnas el texto («Iniciar sesión o registrarte», más
// largo en otros idiomas) no cabía en una línea y se salía del botón; ahora parte en dos.
const PLAN_CTA = "h-auto min-h-11 w-full whitespace-normal py-2.5 text-center leading-snug [text-wrap:balance]"

export function PlansGrid({ freeRedirectTo = "/dashboard" }: PlansGridProps) {
  const router = useRouter()
  const { isLoggedIn, authChecked } = useAuth()
  const { t, language } = useLanguage()
  const { toast } = useToast()
  const plans = getLocalizedPlans(language)
  const currentPlanSlug = useCurrentPlanSlug()
  // Mientras no se sabe con certeza que el visitante ya tiene sesion (authChecked +
  // currentPlanSlug ya montado), se muestra el mismo CTA de "no autenticado" que ve
  // un visitante anonimo — es exactamente lo que el servidor ya mando, asi que no hay
  // salto de hidratacion. Recien despues de eso se revela el flujo real.
  const knowsLoginState = authChecked && currentPlanSlug !== null
  const [isTester, setIsTester] = useState(false)
  // Precio de fundadora para siempre (docs/454): solo se muestra a quien lo tiene.
  const [founderPrice, setFounderPrice] = useState(false)
  useEffect(() => {
    if (!isLoggedIn) return
    fetch("/api/plan/founder-price")
      .then((r) => r.json())
      .then((j) => setFounderPrice(j?.eligible === true))
      .catch(() => undefined)
  }, [isLoggedIn])
  const [showTesterDialog, setShowTesterDialog] = useState(false)
  // docs/457: mensual o anual (dos meses gratis).
  const [interval, setBilling] = useState<BillingInterval>("month")

  // Testers (dueño del proyecto + hasta 10 invitados, ver TESTER_ALLOWLIST_EMAILS) ya
  // tienen el plan más alto aplicado real (ver app/api/plan/dev-account/route.ts) —
  // si intentan "cambiar" a otro plan desde acá, no tiene sentido mandarlos a Stripe
  // ni reescribirles el plan a uno más bajo. Este chequeo es solo para decidir qué
  // mostrar en la UI — no cambia nada por sí mismo.
  useEffect(() => {
    if (!isLoggedIn) return
    fetch("/api/plan/is-tester")
      .then((res) => res.json())
      .then((data) => setIsTester(Boolean(data?.isTester)))
      .catch(() => {})
  }, [isLoggedIn])

  const handleSelectPlan = async (planSlug: string, isFree: boolean) => {
    if (!isFree) trackEvent("upgrade_clicked")
    if (isTester) {
      setShowTesterDialog(true)
      return
    }
    if (isFree) {
      // BUG CORREGIDO (ver docs/76): antes avanzaba a "gratis" en el navegador sin
      // importar si /api/plan/set-free respondía con un error — si el servidor
      // rechazaba el downgrade (ej. no pudo cancelar la suscripción real de Stripe),
      // la persona igual veía "Foodie" localmente mientras seguía pagando el plan
      // viejo de verdad, sin ningún aviso.
      const res = await fetch("/api/plan/set-free", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planSlug }),
      }).catch(() => null)
      const result = await res?.json().catch(() => null)
      if (!res?.ok || (!result?.planSlug && !result?.scheduled)) {
        toast({
          title: t("planes_downgrade_error_title"),
          description: t("planes_downgrade_error_desc"),
          variant: "destructive",
        })
        return
      }
      // Suscripción real de Stripe: la cancelación queda programada para el final del
      // período ya pagado (ver docs/118) — el plan pago sigue activo hasta esa fecha,
      // así que acá no se toca currentPlanSlug ni se redirige a "gratis" todavía.
      // mi-plan/page.tsx ya muestra el aviso "cancelando, termina el [fecha]" apenas
      // el webhook de Stripe escribe cancel_at_period_end (puede tardar unos segundos).
      if (result.scheduled) {
        toast({
          title: t("planes_downgrade_scheduled_title"),
          description: t("planes_downgrade_scheduled_desc"),
        })
        router.push(freeRedirectTo)
        return
      }
      setCurrentPlanSlug(result.planSlug)
      router.push(freeRedirectTo)
    } else {
      // "from=account": distingue a alguien que ya tenía cuenta y solo quiere subir de
      // plan (llegó hasta acá con isLoggedIn=true desde antes) de alguien completando
      // el registro por primera vez — que en /signup/payment.tsx TAMBIÉN tiene
      // isLoggedIn=true en ese punto, porque app/signup/page.tsx ya llamó login() antes
      // de redirigir acá. Sin esta marca, /signup/payment no puede distinguir los dos
      // casos para decidir a dónde vuelve "Volver"/"Cambiar de plan".
      router.push(`/signup/payment?plan=${planSlug}&from=account${interval === "year" ? "&interval=year" : ""}`)
    }
  }

  return (
    <div data-plans-grid className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-5 max-w-7xl mx-auto items-stretch">
      <div className="col-span-full flex justify-center">
        <BillingIntervalToggle value={interval} onChange={setBilling} />
      </div>
      {founderPrice && <p className="col-span-full rounded-lg bg-primary-soft p-3 text-sm text-foreground">{t("planes_founder_price_note")}</p>}
      {plans.map((plan) => (
        <Card
          key={plan.slug}
          id={`plan-${plan.slug}`}
          className={`flex flex-col relative scroll-mt-24 ${
            plan.highlighted ? "border-primary ring-1 ring-primary/30" : "border-border"
          }`}
        >
          {plan.highlighted && (
            <Badge className="absolute -top-3 left-1/2 -translate-x-1/2 bg-primary text-primary-foreground">
              {t("planes_most_chosen_badge")}
            </Badge>
          )}
          <CardHeader className="space-y-2">
            <CardTitle className="text-xl">{plan.name}</CardTitle>
            <PlanPrice listLabel={plan.price} monthlyCents={plan.priceUsdCents} interval={interval} founder={founderPrice} />
            <CardDescription>{plan.tagline}</CardDescription>
          </CardHeader>
          <CardContent className="flex-grow flex flex-col">
            <ul className="space-y-2 text-sm flex-grow">
              {plan.features.map((feature, index) => (
                <li key={index} className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                  <span className="text-foreground">{feature}</span>
                </li>
              ))}
              {SCANNER_RELEASE_READY&&scannerPlanCopy(language,plan.slug)&&(
                <li className="flex items-start gap-2"><Check className="h-4 w-4 text-primary mt-0.5 shrink-0" aria-hidden="true"/><span className="text-foreground">{scannerPlanCopy(language,plan.slug)}</span></li>
              )}
              {/* Lo que NO incluye, dicho en texto (docs/329): antes solo lo marcaba una X gris, y quien
                  lee la página como texto (lector de pantalla, buscadores) lo leía como incluido. */}
              {plan.locked.length > 0 && (
                <li className="pt-2 text-xs font-medium text-muted-foreground">{t("plans_not_included")}</li>
              )}
              {plan.locked.map((feature, index) => (
                <li key={index} className="flex items-start gap-2 opacity-60">
                  <X className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" aria-hidden="true" />
                  <span className="text-muted-foreground">
                    <span className="sr-only">{t("plans_not_included_sr")} </span>
                    {feature}
                  </span>
                </li>
              ))}
            </ul>
            <div className="pt-6 mt-auto">
              {plan.comingSoon ? (
                // Antes: botón desactivado sin salida, mientras la landing ya llevaba este
                // plan a /contacto (docs/134). Ahora ambos llevan al mismo formulario.
                <Button asChild className={PLAN_CTA} variant="outline">
                  <Link href={`/contacto?plan=${plan.slug}`}>{t("landing_plans_cta_sales")}</Link>
                </Button>
              ) : knowsLoginState && isLoggedIn ? (
                currentPlanSlug === plan.slug ? (
                  <Button className={PLAN_CTA} variant="outline" disabled>
                    {t("planes_current_plan")}
                  </Button>
                ) : (
                  <Button
                    className={PLAN_CTA}
                    variant={plan.highlighted ? "default" : "outline"}
                    onClick={() => handleSelectPlan(plan.slug, plan.priceUsdCents === 0)}
                  >
                    {plan.priceUsdCents === 0 ? t("planes_switch_to_plan") : t("planes_upgrade_to_plan")}
                  </Button>
                )
              ) : (
                <Button asChild className={PLAN_CTA} variant={plan.highlighted ? "default" : "outline"}>
                  <Link href={`/signup?plan=${plan.slug}`}>{t("planes_login_or_signup")}</Link>
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      ))}

      {/* docs/457: garantía de 14 días y condiciones del precio de fundadora, visibles antes de contratar. */}
      <div className="col-span-full grid gap-3 md:grid-cols-2" data-testid="plans-guarantee">
        <div className="rounded-lg border border-border bg-card p-4 text-sm">
          <p className="font-semibold text-foreground">{t("planes_guarantee_title")}</p>
          <p className="mt-1 text-muted-foreground">{t("planes_guarantee_body")}</p>
          <p className="mt-2 text-muted-foreground">{t("planes_guarantee_after")}</p>
        </div>
        <div className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">{t("planes_founder_terms")}</div>
      </div>

      <AlertDialog open={showTesterDialog} onOpenChange={setShowTesterDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("planes_tester_dialog_title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("planes_tester_dialog_desc").replace("{plan}", getPlanBySlug(currentPlanSlug).name)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogAction onClick={() => setShowTesterDialog(false)}>{t("planes_tester_dialog_ok")}</AlertDialogAction>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
