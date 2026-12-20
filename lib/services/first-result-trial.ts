/**
 * Prueba de 14 días después del primer resultado (docs/457). Las reglas viven en
 * `lib/first-result-trial.ts`; aquí se leen los datos reales y se aplica el plan con el mismo
 * candado que las fundadoras: solo gana el cambio que encuentra la cuenta todavía en Foodie y
 * sin suscripción.
 */
import type { User } from "@supabase/supabase-js"
import { getSupabaseAdminClient } from "@/lib/supabase/admin"
import { trialDecision, TRIAL_DAYS, type TrialDecision } from "@/lib/first-result-trial"
import { attendsTables, normalizeChannelProfile } from "@/lib/sales-channels"
import { exampleNamesFor } from "@/lib/example-seed"
import { getPlanBySlug } from "@/lib/plans"
import { sendPlanChangedEmail } from "@/lib/services/notify-billing"
import { recordPlanChangeNotice } from "@/lib/services/plan-change-notice"
import { sendOwnerNotification, hondurasTime } from "@/lib/services/notify-owner"
import { adminAccountUrl } from "@/lib/admin/open-account"

export async function firstResultTrialFor(user: User, now = Date.now()): Promise<TrialDecision> {
  const admin = getSupabaseAdminClient()
  const [{ data: planRow }, { count }] = await Promise.all([
    admin.from("account_plans").select("plan_slug, stripe_subscription_id").eq("account_id", user.id).maybeSingle(),
    // Recetas propias con costo; la de ejemplo la siembra la app y no cuenta (docs/379).
    admin.from("recipes").select("id", { count: "exact", head: true }).eq("owner_id", user.id).gt("total_cost", 0).not("name", "in", exampleNamesFor("recipes")),
  ])
  return trialDecision({
    now,
    planSlug: planRow?.plan_slug ?? "foodie",
    hasSubscription: Boolean(planRow?.stripe_subscription_id),
    costedRecipes: count ?? 0,
    meta: (user.app_metadata || {}) as Record<string, unknown>,
    tables: attendsTables(normalizeChannelProfile((user.user_metadata as Record<string, unknown> | undefined)?.sales_channels)),
  })
}

export async function grantFirstResultTrial(user: User, now = Date.now()): Promise<TrialDecision> {
  const decision = await firstResultTrialFor(user, now)
  if (!decision.eligible) return decision
  const admin = getSupabaseAdminClient()
  const newPlan = { plan_slug: decision.planSlug, plan_expires_at: decision.expiresAt, updated_at: new Date(now).toISOString() }
  const { data: existing } = await admin.from("account_plans").select("account_id").eq("account_id", user.id).maybeSingle()
  const claim = existing
    ? await admin.from("account_plans").update(newPlan).eq("account_id", user.id).eq("plan_slug", "foodie").is("stripe_subscription_id", null).select("account_id")
    : await admin.from("account_plans").insert({ account_id: user.id, ...newPlan }).select("account_id")
  if (claim.error || !claim.data || claim.data.length === 0) return { eligible: false }

  // Marca «ya la tuvo» (una sola vez para siempre).
  const { error: markError } = await admin.auth.admin.updateUserById(user.id, {
    app_metadata: { ...(user.app_metadata || {}), trial_grant: { at: new Date(now).toISOString(), plan: decision.planSlug } },
  })
  if (markError) console.error("[first-result-trial] No se pudo marcar la cuenta (el plan ya quedó aplicado):", markError)

  const expiresAtUnixSeconds = Math.floor(new Date(decision.expiresAt).getTime() / 1000)
  try {
    await sendPlanChangedEmail({ accountId: user.id, fromPlanSlug: "foodie", toPlanSlug: decision.planSlug, nextChargeUnixSeconds: null, nextChargeAmountCents: null, expiresAtUnixSeconds, source: "admin" })
  } catch (error) {
    console.error("[first-result-trial] Error mandando el correo de cambio de plan:", error)
  }
  await recordPlanChangeNotice({ accountId: user.id, fromPlanSlug: "foodie", toPlanSlug: decision.planSlug, amountCents: null, nextChargeUnixSeconds: null, expiresAtUnixSeconds, source: "admin", origin: "trial" }).catch(() => undefined)
  await sendOwnerNotification({
    topic: "billing",
    subject: `Prueba de ${TRIAL_DAYS} días: ${getPlanBySlug(decision.planSlug)?.name ?? decision.planSlug}`,
    rows: [
      ["Cuenta", user.email],
      ["Plan", getPlanBySlug(decision.planSlug)?.name ?? decision.planSlug],
      ["Vence", hondurasTime(decision.expiresAt)],
    ],
    footnote: "La pidió después de su primera receta con costo. Sin tarjeta: al vencer vuelve a Foodie sola.",
    label: "prueba de 14 días",
    url: adminAccountUrl({ userId: user.id }),
  }).catch(() => undefined)
  return decision
}
