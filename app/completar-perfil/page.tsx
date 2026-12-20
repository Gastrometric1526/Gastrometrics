"use client"

/**
 * Completar el perfil después de entrar con Google (docs/254): nombre, país, moneda,
 * aceptación de los Términos y novedades por correo, como en el registro con correo.
 * Desde docs/452 también es el segundo paso del registro corto: quien ya aceptó los Términos no
 * los ve otra vez. Tipo de cocina, tamaño, experiencia y qué resolver primero son opcionales.
 */

import { useEffect, useState } from "react"
import Link from "next/link"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { AuthShell } from "@/components/auth-shell"
import { readReferralCode } from "@/components/referral-signup-banner"
import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { useAuth } from "@/contexts/auth-context"
import { useLanguage } from "@/contexts/language-context"
import { BUSINESS_SIZES, BUSINESS_TYPES, COUNTRIES, EXPERIENCE_LEVELS } from "@/lib/types/user"
import { FIRST_GOALS, type FirstGoal } from "@/lib/first-goal"
import { SELLING_MODES, profileFromSellingModes, type SellingMode } from "@/lib/sales-channels"
import { saveChannelProfile } from "@/lib/storage/sales-channels"
import { safeNextPath } from "@/lib/google-signin"

export default function CompleteProfilePage() {
  const { user, userProfile, authChecked } = useAuth()
  const { t, language } = useLanguage()
  const [fullName, setFullName] = useState("")
  const [nationality, setNationality] = useState("")
  const [currency, setCurrency] = useState("")
  const [businessType, setBusinessType] = useState("")
  const [businessSize, setBusinessSize] = useState("")
  const [experience, setExperience] = useState("")
  const [goal, setGoal] = useState<FirstGoal | null>(null)
  // «¿Cómo vendes?» (docs/455): deja configurados los canales del negocio principal.
  const [modes, setModes] = useState<SellingMode[]>([])
  const toggleMode = (m: SellingMode) => setModes((list) => (list.includes(m) ? list.filter((x) => x !== m) : [...list, m]))
  const alreadyAccepted = Boolean(userProfile?.termsVersion)
  const [acceptedTerms, setAcceptedTerms] = useState(false)
  const [productUpdatesOptIn, setProductUpdatesOptIn] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    const meta = (user?.user_metadata || {}) as { full_name?: string; name?: string }
    setFullName((current) => current || userProfile?.fullName || meta.full_name || meta.name || "")
  }, [user, userProfile])

  useEffect(() => {
    if (authChecked && !user) window.location.replace("/login")
  }, [authChecked, user])

  const chooseCountry = (code: string) => {
    setNationality(code)
    const country = COUNTRIES.find((c) => c.code === code)
    if (country) setCurrency(country.currency)
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!alreadyAccepted && !acceptedTerms) {
      setError(t("signup_error_terms_required"))
      return
    }
    if (!fullName.trim() || !nationality || !currency) {
      setError(t("complete_profile_error"))
      return
    }
    setSaving(true)
    setError("")
    try {
      const res = await fetch("/api/auth/complete-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: fullName.trim(),
          nationality,
          currency,
          preferredLanguage: language,
          productUpdatesOptIn,
          acceptedTerms,
          businessType,
          businessSize,
          industryExperience: experience,
          firstGoal: goal,
          referralCode: readReferralCode(null) || undefined,
        }),
      })
      if (!res.ok) throw new Error(String(res.status))
      // El navegador vuelve a leer la cuenta para que la bienvenida sepa qué quiere resolver primero.
      await getSupabaseBrowserClient().auth.refreshSession().catch(() => null)
      // Solo sugiere: si no se guarda, la app sigue con todos los canales.
      if (modes.length > 0) await saveChannelProfile(null, profileFromSellingModes(modes)).catch(() => false)
      // Recarga completa: el perfil de la sesión se vuelve a leer con los Términos aceptados.
      window.location.assign(safeNextPath(new URLSearchParams(window.location.search).get("next")))
    } catch {
      setError(t("complete_profile_error"))
      setSaving(false)
    }
  }

  const currencies = COUNTRIES.filter((c, i, all) => i === all.findIndex((o) => o.currency === c.currency))

  return (
    <AuthShell>
      <Card className="border-border bg-card w-full max-w-md">
        <CardHeader className="text-center space-y-2">
          <CardTitle className="text-2xl font-bold text-foreground">{t("complete_profile_title")}</CardTitle>
          <CardDescription className="text-muted-foreground">{t(alreadyAccepted ? "complete_profile_desc_short" : "complete_profile_desc")}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="fullName" className="text-foreground font-medium">
                {t("signup_field_full_name")}
              </Label>
              <Input id="fullName" value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={120} required />
            </div>
            <div className="space-y-2">
              <Label className="text-foreground font-medium flex items-center gap-2">
                {t("settings_country")}
              </Label>
              <Select value={nationality} onValueChange={chooseCountry}>
                <SelectTrigger>
                  <SelectValue placeholder={t("signup_placeholder_country")} />
                </SelectTrigger>
                <SelectContent>
                  {COUNTRIES.map((country) => (
                    <SelectItem key={country.code} value={country.code}>
                      {t(country.labelKey)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label className="text-foreground font-medium">{t("signup_field_currency")}</Label>
              <Select value={currency} onValueChange={setCurrency}>
                <SelectTrigger>
                  <SelectValue placeholder={t("signup_placeholder_currency")} />
                </SelectTrigger>
                <SelectContent>
                  {currencies.map((country) => (
                    <SelectItem key={country.currency} value={country.currency}>
                      {country.currency} ({country.symbol})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{t("signup_currency_hint")}</p>
            </div>
            <div className="space-y-2">
              <Label className="text-foreground font-medium">
                {t("signup_field_business_type")} <span className="font-normal text-muted-foreground">({t("complete_profile_optional")})</span>
              </Label>
              <Select value={businessType} onValueChange={setBusinessType}>
                <SelectTrigger>
                  <SelectValue placeholder={t("complete_profile_choose")} />
                </SelectTrigger>
                <SelectContent>
                  {BUSINESS_TYPES.map((b) => (
                    <SelectItem key={b.value} value={b.value}>
                      {t(b.labelKey)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-foreground">
                {t("complete_profile_goal")} <span className="font-normal text-muted-foreground">({t("complete_profile_optional")})</span>
              </legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {FIRST_GOALS.map((g) => (
                  <Button
                    key={g}
                    type="button"
                    variant={goal === g ? "selected" : "outline"}
                    aria-pressed={goal === g}
                    className="h-auto min-h-11 justify-start whitespace-normal px-3 py-2 text-left font-medium"
                    onClick={() => setGoal(goal === g ? null : g)}
                  >
                    {t(`goal_${g}`)}
                  </Button>
                ))}
              </div>
            </fieldset>
            <fieldset className="space-y-2" data-testid="selling-modes">
              <legend className="text-sm font-medium text-foreground">
                {t("complete_profile_selling")} <span className="font-normal text-muted-foreground">({t("complete_profile_optional")})</span>
              </legend>
              <p className="text-xs text-muted-foreground">{t("complete_profile_selling_hint")}</p>
              <div className="grid grid-cols-2 gap-2">
                {SELLING_MODES.map((m) => (
                  <Button
                    key={m}
                    type="button"
                    variant={modes.includes(m) ? "selected" : "outline"}
                    aria-pressed={modes.includes(m)}
                    className="h-auto min-h-11 justify-start whitespace-normal px-3 py-2 text-left font-medium"
                    onClick={() => toggleMode(m)}
                  >
                    {t(`selling_${m}`)}
                  </Button>
                ))}
              </div>
            </fieldset>
            <details className="rounded-lg border border-border p-3">
              <summary className="cursor-pointer text-sm font-medium text-foreground">{t("complete_profile_more")}</summary>
              <div className="mt-3 space-y-4">
                {[
                  { label: "signup_field_business_size" as const, value: businessSize, set: setBusinessSize, options: BUSINESS_SIZES },
                  { label: "signup_field_experience" as const, value: experience, set: setExperience, options: EXPERIENCE_LEVELS },
                ].map((f) => (
                  <div key={f.label} className="space-y-2">
                    <Label className="text-foreground font-medium">{t(f.label)}</Label>
                    <Select value={f.value} onValueChange={f.set}>
                      <SelectTrigger>
                        <SelectValue placeholder={t("complete_profile_choose")} />
                      </SelectTrigger>
                      <SelectContent>
                        {f.options.map((o) => (
                          <SelectItem key={o.value} value={o.value}>
                            {t(o.labelKey)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ))}
              </div>
            </details>
            {!alreadyAccepted && (
              <>
                <div className="flex items-start gap-3">
                  <Checkbox id="terms" checked={acceptedTerms} onCheckedChange={(v) => setAcceptedTerms(v === true)} />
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
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Checkbox id="updates" checked={productUpdatesOptIn} onCheckedChange={(v) => setProductUpdatesOptIn(v === true)} />
                  <div className="space-y-1">
                    <Label htmlFor="updates" className="text-sm font-medium leading-none cursor-pointer">
                      {t("signup_product_updates_label")}
                    </Label>
                    <p className="text-xs text-muted-foreground">{t("signup_product_updates_desc")}</p>
                  </div>
                </div>
              </>
            )}
            {error && (
              <p className="text-sm text-destructive" role="alert">
                {error}
              </p>
            )}
            <Button type="submit" className="w-full" disabled={saving}>
              {t("complete_profile_submit")}
            </Button>
          </form>
        </CardContent>
      </Card>
    </AuthShell>
  )
}
