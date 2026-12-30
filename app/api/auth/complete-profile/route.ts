/**
 * Completar el perfil después de entrar con Google (docs/254). Google solo da el nombre y el
 * correo: aquí se guardan país, moneda, idioma y la aceptación de los Términos, igual que en
 * el registro con correo (app/api/auth/signup/route.ts), y la invitación de un colega si venía
 * de un enlace /r/<código>.
 * Desde docs/452 también completa las cuentas del registro corto, que ya aceptaron los Términos:
 * a ellas no se les vuelve a pedir ni se les cambia la fecha en que aceptaron.
 */

import { NextResponse } from "next/server"
import { getSupabaseServerClient } from "@/lib/supabase/server"
import { getSupabaseAdminClient } from "@/lib/supabase/admin"
import { CURRENT_LEGAL_VERSION } from "@/lib/legal"
import { BUSINESS_SIZES, BUSINESS_TYPES, COUNTRIES, EXPERIENCE_LEVELS } from "@/lib/types/user"
import { isFirstGoal } from "@/lib/first-goal"
import { normalizeEmailLang } from "@/lib/i18n/email-labels"
import { REFERRAL } from "@/lib/referrals"
import { recordReferralAtSignup } from "@/lib/services/referrals"
import { authProviders } from "@/lib/google-signin"
import { CHANGELOG_BASELINE_KEY, currentChangelogBaseline } from "@/lib/changelog-visibility"

export async function POST(request: Request) {
  const supabase = getSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "No autorizado." }, { status: 401 })

  const body = await request.json().catch(() => null)
  const fullName = typeof body?.fullName === "string" ? body.fullName.trim().slice(0, 120) : ""
  const nationality = typeof body?.nationality === "string" ? body.nationality : ""
  const currency = typeof body?.currency === "string" ? body.currency : ""
  const language = normalizeEmailLang(body?.preferredLanguage)
  const productUpdatesOptIn = body?.productUpdatesOptIn === true

  // Opcionales: solo valores conocidos.
  const businessType = BUSINESS_TYPES.find((b) => b.value === body?.businessType)?.value ?? ""
  const businessSize = BUSINESS_SIZES.find((b) => b.value === body?.businessSize)?.value ?? ""
  const industryExperience = EXPERIENCE_LEVELS.find((b) => b.value === body?.industryExperience)?.value ?? ""
  const firstGoal = isFirstGoal(body?.firstGoal) ? body.firstGoal : null

  const admin = getSupabaseAdminClient()
  const { data: beforeRow, error: beforeError } = await admin.from("profiles").select("terms_version").eq("id", user.id).maybeSingle()
  const alreadyAccepted = Boolean((beforeRow as { terms_version?: string | null } | null)?.terms_version)
  if (!alreadyAccepted && body?.acceptedTerms !== true) {
    return NextResponse.json({ error: "Debes aceptar los Términos de Uso, la Política de Privacidad y el Aviso de Responsabilidad." }, { status: 400 })
  }
  if (!fullName || !COUNTRIES.some((c) => c.code === nationality) || !COUNTRIES.some((c) => c.currency === currency)) {
    return NextResponse.json({ error: "Faltan datos." }, { status: 400 })
  }

  const consent = alreadyAccepted
    ? {}
    : { product_updates_opt_in: productUpdatesOptIn, terms_accepted_at: new Date().toISOString(), terms_version: CURRENT_LEGAL_VERSION }
  const details = {
    ...(businessType ? { business_type: businessType } : {}),
    ...(businessSize ? { business_size: businessSize } : {}),
    ...(industryExperience ? { industry_experience: industryExperience } : {}),
  }
  const { error } = await admin
    .from("profiles")
    .update({
      full_name: fullName,
      nationality,
      currency,
      preferred_language: language,
      ...details,
      ...consent,
    } as never)
    .eq("id", user.id)
  if (error) {
    console.error("[api/auth/complete-profile] No se pudo guardar el perfil:", error)
    return NextResponse.json({ error: "No se pudo guardar." }, { status: 500 })
  }
  // Google crea la identidad fuera de esta app; su primer perfil obligatorio es el alta de
  // producto (signup_completed abajo). Nunca aplicar a una cuenta enlazada con correo, que
  // ya aceptó términos, que ya tiene marca, o cuyo estado anterior no pudo leerse.
  const providers = authProviders(user)
  const firstGoogleSignup = !beforeError && !!beforeRow && !alreadyAccepted
    && providers.length === 1 && providers[0] === "google"
    && user.user_metadata?.[CHANGELOG_BASELINE_KEY] === undefined
  await admin.auth.admin.updateUserById(user.id, {
    user_metadata: {
      ...(user.user_metadata || {}),
      ...(firstGoogleSignup ? currentChangelogBaseline() : {}),
      full_name: fullName,
      nationality,
      currency,
      preferred_language: language,
      ...details,
      ...consent,
      ...(firstGoal ? { first_goal: firstGoal } : {}),
      profile_pending: false,
    },
  })

  // Solo la primera vez: invitación de un colega y evento de registro del embudo.
  if (!alreadyAccepted) {
    const cookieCode = (request.headers.get("cookie") || "")
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${REFERRAL.cookieName}=`))
      ?.slice(REFERRAL.cookieName.length + 1)
    const referralCode = typeof body?.referralCode === "string" && body.referralCode ? body.referralCode : cookieCode
    if (referralCode) {
      try {
        await recordReferralAtSignup(user.id, referralCode, { email: user.email || undefined, name: fullName, language })
      } catch (referralError) {
        console.error("[api/auth/complete-profile] Error registrando la invitación:", referralError)
      }
    }
    const { error: eventError } = await admin.from("product_events").insert([{ event_name: "signup_completed" }] as never)
    if (eventError) console.error("[api/auth/complete-profile] Error registrando el evento:", eventError)
  }

  const { error: doneError } = await admin.from("product_events").insert([{ event_name: "profile_completed" }] as never)
  if (doneError) console.error("[api/auth/complete-profile] Error registrando el evento:", doneError)

  return NextResponse.json({ ok: true })
}
