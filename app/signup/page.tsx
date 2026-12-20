"use client"

import type React from "react"
import { Suspense, useEffect, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import { setCurrentPlanSlug } from "@/lib/plan-access"
import { getLocalizedPlans } from "@/lib/plans"
import { setPendingSignupPlan, consumePendingSignupPlan } from "@/lib/pending-signup-plan"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ReferralSignupBanner, readReferralCode } from "@/components/referral-signup-banner"
import { GoogleSignInButton } from "@/components/google-sign-in-button"
import { Checkbox } from "@/components/ui/checkbox"
import { GastrometricsLogo } from "@/components/gastrometrics-logo"
import { ArrowLeft, Mail, Eye, EyeOff } from "lucide-react"
import { useAuth } from "@/contexts/auth-context"
import { useLanguage } from "@/contexts/language-context"
import { storePasswordHash } from "@/lib/utils/password-hash"
import { passwordSchema } from "@/lib/validations/auth"
import { trackEvent } from "@/lib/analytics/track-event"
import { AuthShell } from "@/components/auth-shell"
import { trackSignupConversion } from "@/lib/ads-consent"
import { ResendConfirmationButton } from "@/components/resend-confirmation-button"

// BUG CORREGIDO: useSearchParams() (para leer ?plan=) exige un límite de Suspense
// por encima para poder pre-renderizarse estáticamente — sin él, `next build` fallaba
// en esta página (ver misma corrección en components/sidebar.tsx).
export default function SignupPage() {
  return (
    <Suspense fallback={null}>
      <SignupPageInner />
    </Suspense>
  )
}

function SignupPageInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { login, signUp } = useAuth()
  const { t, language } = useLanguage()
  // Planes que se muestran en el registro — todos. Un plan con `comingSoon` (hoy ninguno:
  // Chef Ejecutivo se contrata directo desde docs/239) se mostraría sin poder elegirse,
  // con «Hablar con ventas».
  const selectablePlans = getLocalizedPlans(language).filter((plan) => !plan.comingSoon)
  const planFromUrl = searchParams.get("plan")
  // Invitación de un colega (docs/179): ?ref= o la cookie de /r/<código>.
  const [referralCode, setReferralCode] = useState<string | null>(null)
  useEffect(() => {
    setReferralCode(readReferralCode(searchParams.get("ref")))
  }, [searchParams])
  // Si llegan con ?plan=chef-ejecutivo (o cualquier slug que no exista) desde afuera,
  // cae a "foodie" en vez de dejar seleccionado algo no comprable.
  const initialPlanSlug = selectablePlans.some((plan) => plan.slug === planFromUrl) ? planFromUrl! : "foodie"
  // Registro corto (docs/452, pedido del dueño): aquí solo correo, contraseña y términos. Nombre,
  // país, moneda y tipo de cocina se preguntan dentro, en /completar-perfil. El plan se elige
  // en /planes: si llega uno en la dirección se dice cuál es; si no, se empieza con el gratuito.
  const [selectedPlanSlug, setSelectedPlanSlug] = useState(initialPlanSlug)
  const selectedPlan = selectablePlans.find((plan) => plan.slug === selectedPlanSlug)
  const [isLoading, setIsLoading] = useState(false)
  const [showCheckEmail, setShowCheckEmail] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [acceptedTerms, setAcceptedTerms] = useState(false)
  const [productUpdatesOptIn, setProductUpdatesOptIn] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})

  const [formData, setFormData] = useState({ email: "", password: "" })
  // Empezó a escribir: un solo aviso por visita, sin datos de la persona (para ver dónde se quedan).
  const started = useRef(false)

  const updateFormData = (field: "email" | "password", value: string) => {
    if (!started.current) {
      started.current = true
      trackEvent("signup_started")
    }
    setFormData((prev) => ({ ...prev, [field]: value }))
    setErrors((prev) => ({ ...prev, [field]: "" }))
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    const found: Record<string, string> = {}
    if (!/^\S+@\S+\.\S+$/.test(formData.email.trim())) found.email = t("signup_error_email_invalid")
    if (!passwordSchema.safeParse(formData.password).success) found.password = t("signup_error_password_rules")
    if (!acceptedTerms) found.terms = t("signup_error_terms_required")
    setErrors(found)
    if (Object.keys(found).length > 0) return

    setIsLoading(true)

    // Se guarda ANTES de intentar el login — si la cuenta exige confirmar el correo
    // (el caso normal, ver comentario de cabecera de lib/pending-signup-plan.ts), el
    // intento de abajo va a fallar y la persona recién vuelve a tener sesión real más
    // tarde desde /login, que también sabe leer esto (ver app/login/page.tsx).
    if (selectedPlanSlug !== "foodie") {
      setPendingSignupPlan(selectedPlanSlug)
    }

    try {
      await signUp(formData.email.trim(), formData.password, null, { preferredLanguage: language, productUpdatesOptIn, acceptedTerms, referralCode })

      // Contraseña local (ver lib/utils/password-hash.ts) para el chequeo de "confirma
      // tu contraseña" al cambiar el correo en Configuración — independiente de la
      // contraseña real que ahora vive en Supabase Auth.
      await storePasswordHash(formData.password)
      // Cuenta nueva = conversión de Google Ads, solo si la persona aceptó las cookies (docs/420).
      trackSignupConversion()
      // El correo de "confirma tu cuenta" (plantilla de marca, no el genérico de
      // Supabase) ya lo mandó app/api/auth/signup/route.ts, llamado dentro de
      // signUp() de arriba — no hace falta un segundo correo de bienvenida acá
      // encima, llegarían casi al mismo tiempo y uno pisaría al otro en la bandeja.

      // Intenta loguear de inmediato. Si el proyecto de Supabase exige confirmar el
      // correo antes de poder iniciar sesión, esto falla con un error específico — en
      // ese caso la cuenta sí se creó, solo falta que confirmen el correo primero.
      try {
        await login(formData.email.trim(), formData.password)
      } catch (loginError: any) {
        const message = typeof loginError?.message === "string" ? loginError.message.toLowerCase() : ""
        // docs/421: toda cuenta nueva confirma su correo antes de usarse; login() cierra la
        // sesión de una cuenta sin confirmar, así que aquí siempre se pide revisar el correo.
        if (message.includes("confirm")) {
          setShowCheckEmail(true)
          return
        }
        throw loginError
      }

      // Los planes pagos pasan por un paso de método de pago antes del dashboard; el
      // plan gratuito va directo. consumePendingSignupPlan() (no selectedPlanSlug
      // directo) porque este login inmediato es el único punto donde SÍ hace falta
      // consumirlo ahora — si en cambio la cuenta exigió confirmar el correo primero,
      // este bloque nunca se ejecuta y queda pendiente para cuando entren por /login.
      const pendingPlan = consumePendingSignupPlan()
      if (pendingPlan) {
        router.push(`/signup/payment?plan=${pendingPlan}`)
      } else {
        setCurrentPlanSlug("foodie")
        router.push("/dashboard")
      }
    } catch (error: any) {
      console.error("Registration error:", error)
      const rawMessage = typeof error?.message === "string" ? error.message : ""
      const message = rawMessage.toLowerCase()
      // "EMAIL_ALREADY_REGISTERED" es el código exacto que devuelve nuestra propia ruta
      // (app/api/auth/signup/route.ts) cuando YA verificó, contra la base real, que el
      // correo existe — ver docs/75. Las otras dos frases quedan como respaldo por si
      // Supabase llega a rechazar el alta con su propio mensaje en algún otro caso.
      if (
        rawMessage === "EMAIL_ALREADY_REGISTERED" ||
        message.includes("already registered") ||
        message.includes("already exists")
      ) {
        setErrors({ submit: t("signup_error_email_taken") })
      } else {
        setErrors({ submit: t("signup_error_generic") })
      }
    } finally {
      setIsLoading(false)
    }
  }

  if (showCheckEmail) {
    return (
      <AuthShell>
        <div className="w-full max-w-md space-y-6 text-center">
          <div className="flex flex-col items-center justify-center gap-2">
            <GastrometricsLogo className="h-16 w-16" variant="brand" />
          </div>
          <Card className="border-border bg-card/95 backdrop-blur">
            <CardContent className="pt-8 pb-8 space-y-4">
              <div className="w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center mx-auto">
                <Mail className="h-8 w-8 text-primary" />
              </div>
              <h2 className="text-xl font-semibold text-foreground">{t("signup_check_email_title")}</h2>
              <p className="text-muted-foreground">{t("signup_check_email_desc")}</p>
              <p className="text-sm text-muted-foreground">{t("signup_check_email_spam_note")}</p>
              {/* ¿No llegó? Reenviar (docs/204). */}
              {formData.email && <ResendConfirmationButton email={formData.email} className="w-full" />}
              <Button onClick={() => router.push("/login")} className="w-full">
                {t("signup_login_link")}
              </Button>
            </CardContent>
          </Card>
        </div>
      </AuthShell>
    )
  }

  return (
    <AuthShell>
      <div className="w-full max-w-md space-y-6">
        {/* Header */}
        <div className="text-center space-y-2">
          <Link
            href="/login"
            className="inline-flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors text-sm"
          >
            <ArrowLeft className="h-4 w-4" />
            {t("signup_login_link")}
          </Link>
          {/* Lockup vertical, 64px: primer punto de contacto con la marca (ver docs/36). */}
          <div className="flex flex-col items-center justify-center gap-2">
            <GastrometricsLogo className="h-16 w-16" variant="brand" />
            <h1 className="text-3xl font-bold text-foreground">Gastrometrics</h1>
          </div>
        </div>

        <ReferralSignupBanner code={referralCode} />

        <Card className="border-border bg-card/95 backdrop-blur">
          <CardHeader className="text-center space-y-2 pb-6">
            <CardTitle className="text-2xl font-bold text-foreground">{t("signup_title_new")}</CardTitle>
            <CardDescription className="text-muted-foreground">{t("signup_subtitle_new")}</CardDescription>
          </CardHeader>

          <CardContent className="space-y-6">
            <GoogleSignInButton />
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div className="space-y-2">
                <Label htmlFor="email" className="text-foreground font-medium">
                  {t("login_email")}
                </Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder={t("signup_placeholder_email")}
                  value={formData.email}
                  onChange={(e) => updateFormData("email", e.target.value)}
                  aria-invalid={Boolean(errors.email)}
                  className={errors.email ? "border-destructive" : ""}
                />
                {errors.email && <p className="text-sm text-destructive">{errors.email}</p>}
              </div>

              <div className="space-y-2">
                <Label htmlFor="password" className="text-foreground font-medium">
                  {t("login_password")}
                </Label>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="••••••••"
                    value={formData.password}
                    onChange={(e) => updateFormData("password", e.target.value)}
                    aria-invalid={Boolean(errors.password)}
                    className={errors.password ? "border-destructive pr-12" : "pr-12"}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={t(showPassword ? "signup_hide_password" : "signup_show_password")}
                    className="absolute right-0 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <p className={"text-xs " + (errors.password ? "text-destructive" : "text-muted-foreground")}>{errors.password || t("signup_password_hint")}</p>
              </div>

              <div className="flex items-start gap-3">
                <Checkbox
                  id="terms"
                  checked={acceptedTerms}
                  onCheckedChange={(checked) => {
                    setAcceptedTerms(checked === true)
                    setErrors((prev) => ({ ...prev, terms: "" }))
                  }}
                  className={errors.terms ? "border-destructive" : ""}
                />
                <div className="space-y-1">
                  <Label htmlFor="terms" className="text-sm font-medium leading-none cursor-pointer">
                    {t("signup_accept_terms_label")}
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    {t("signup_terms_intro")}{" "}
                    <Link href="/terminos-de-uso" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                      {t("signup_terms_link")}
                    </Link>
                    {", "}
                    <Link href="/politica-privacidad" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                      {t("signup_privacy_link")}
                    </Link>{" "}
                    {t("signup_terms_and")}{" "}
                    <Link href="/aviso-de-responsabilidad" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                      {t("signup_liability_link")}
                    </Link>
                    .
                  </p>
                  {errors.terms && <p className="text-sm text-destructive">{errors.terms}</p>}
                </div>
              </div>

              {/* Opcional a propósito: nunca bloquea (docs/72). */}
              <div className="flex items-start gap-3">
                <Checkbox id="productUpdates" checked={productUpdatesOptIn} onCheckedChange={(checked) => setProductUpdatesOptIn(checked === true)} />
                <Label htmlFor="productUpdates" className="text-sm font-normal leading-snug cursor-pointer text-muted-foreground">
                  {t("signup_product_updates_label")}
                </Label>
              </div>

              {errors.submit && (
                <p role="alert" className="text-sm text-destructive text-center">
                  {errors.submit}
                </p>
              )}

              <Button type="submit" disabled={isLoading} className="h-11 w-full">
                {isLoading ? t("signup_creating_account") : t(selectedPlanSlug === "foodie" ? "signup_submit_free" : "signup_submit")}
              </Button>

              <p className="text-center text-sm text-muted-foreground">
                {selectedPlanSlug === "foodie" || !selectedPlan ? (
                  t("signup_plan_free_note")
                ) : (
                  <>
                    {t("signup_plan_chosen").replace("{plan}", selectedPlan.name).replace("{price}", selectedPlan.price)} {t("signup_plan_paid_note")}{" "}
                    <button type="button" onClick={() => setSelectedPlanSlug("foodie")} className="font-medium text-primary hover:underline">
                      {t("signup_plan_use_free")}
                    </button>
                  </>
                )}
              </p>
            </form>
          </CardContent>
        </Card>

        {/* Footer */}
        <div className="text-center text-xs text-muted-foreground">
          <p>
            {t("signup_need_help")}{" "}
            {/* BUG CORREGIDO: apuntaba a /support, una ruta que nunca existió (404) — /contacto
                es la página de soporte real de la app. */}
            <Link href="/contacto" className="text-primary hover:underline">
              {t("signup_contact_support")}
            </Link>
          </p>
        </div>
      </div>
    </AuthShell>
  )
}
