/**
 * Programa automático "100 cocinas fundadoras" (docs/158), parte con base de datos. La
 * decisión (quién, cuándo) es pura y vive en lib/founder-program.ts.
 *
 * - La posición de la cuenta sale de profiles.created_at (la fila se crea al registrarse):
 *   cuenta todas las cuentas, también las que ya existían antes del programa.
 * - Desde docs/201 (pedido del dueño) solo cuentan las cuentas con el correo CONFIRMADO, y el
 *   plan solo se da cuando la persona confirma: sin confirmar no puede entrar, no es usuario.
 *   Las que ya lo recibieron lo conservan.
 * - "Una sola vez" se guarda en app_metadata.founder_grant del usuario (Supabase Auth),
 *   sin migración nueva. Si llegan varias llamadas a la vez, el candado es el cambio
 *   condicional de account_plans (solo cambia si sigue en Foodie): una sola avisa (docs/163).
 * - El cambio de plan es el mismo que hace /admin (account_plans + correo de cambio de
 *   plan + aviso del Dashboard), así que se ve y se puede deshacer desde /admin igual.
 */

import { intervalOfPrice, periodChargeCents } from "@/lib/billing-interval"
import { getStripeClient, getOrCreateSubscriptionProductId, isStripeConfigured } from "@/lib/stripe/client"
import { getPlanBySlug } from "@/lib/plans"
import { getSupabaseAdminClient } from "@/lib/supabase/admin"
import { FOUNDER_PROGRAM, founderDecision, founderDiscountEligible, founderPriceCents, founderHoldsSeat, founderPeriodEnd, founderSeatReleased, founderStatus, revokedFounderGrant, type FounderDecision, type FounderGrantMeta, type FounderStatus } from "@/lib/founder-program"
import { sendPlanChangedEmail } from "@/lib/services/notify-billing"
import { recordPlanChangeNotice } from "@/lib/services/plan-change-notice"
import { sendOwnerNotification, hondurasTime } from "@/lib/services/notify-owner"
import { isConfirmedAccount } from "@/lib/admin/confirmed-accounts"
import { selectAll } from "@/lib/admin/select-all"
import { adminAccountUrl } from "@/lib/admin/open-account"
import { exampleNamesFor } from "@/lib/example-seed"

/**
 * Cuentas con el correo confirmado (Supabase Auth) y, de las fundadoras, cuándo se les dio
 * el plan (app_metadata.founder_grant.at).
 */
async function confirmedAccounts(): Promise<{ ids: Set<string>; founders: Map<string, string>; revoked: Set<string> }> {
  const admin = getSupabaseAdminClient()
  const ids = new Set<string>()
  const founders = new Map<string, string>()
  // Revocadas desde /admin (docs/396): ya no ocupan lugar, sin importar su período ni sus recetas.
  const revoked = new Set<string>()
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 })
    if (error) throw error
    for (const u of data.users) {
      if (!isConfirmedAccount(u)) continue
      ids.add(u.id)
      const grant = (u.app_metadata as Record<string, unknown> | undefined)?.founder_grant as FounderGrantMeta | undefined
      if (grant?.seat === "revoked") revoked.add(u.id)
      else if (grant?.at) founders.set(u.id, grant.at)
    }
    if (data.users.length < 200) break
  }
  return { ids, founders, revoked }
}

/**
 * Recetas que cada fundadora con el período terminado creó dentro de sus 30 días (docs/289):
 * las que siguen (por `created_at`) y las que mandó a la papelera antes de que terminara.
 */
async function founderRecipeCounts(ended: [string, string][]): Promise<Map<string, number>> {
  const counts = new Map<string, number>()
  if (ended.length === 0) return counts
  const admin = getSupabaseAdminClient()
  const ids = ended.map(([id]) => id)
  const [recipes, trash] = await Promise.all([
    selectAll<{ owner_id: string; created_at: string }>((from, to) => admin.from("recipes").select("owner_id, created_at").in("owner_id", ids).not("name", "in", exampleNamesFor("recipes")).range(from, to)),
    selectAll<{ owner_id: string; deleted_at: string }>((from, to) => admin.from("recipes_trash").select("owner_id, deleted_at").in("owner_id", ids).not("data->>name", "in", exampleNamesFor("recipes")).range(from, to)),
  ])
  if (recipes.error) throw recipes.error
  if (trash.error) throw trash.error
  for (const [id, at] of ended) {
    const end = founderPeriodEnd(at)
    counts.set(
      id,
      (recipes.data ?? []).filter((r) => r.owner_id === id && new Date(r.created_at).getTime() <= end).length +
        (trash.data ?? []).filter((r) => r.owner_id === id && new Date(r.deleted_at).getTime() <= end).length,
    )
  }
  return counts
}

/**
 * Fundadoras que liberaron su lugar (docs/289): terminaron sus 30 días con menos de
 * `minRecipesToKeepSeat` recetas creadas dentro del período.
 */
export async function releasedFounderIds(founders: Map<string, string>, now = Date.now()): Promise<Set<string>> {
  const ended = [...founders].filter(([, at]) => now >= founderPeriodEnd(at))
  const released = new Set<string>()
  const counts = await founderRecipeCounts(ended)
  for (const [id, at] of ended) {
    if (founderSeatReleased({ grantedAt: at, recipesInPeriod: counts.get(id) ?? 0, now })) released.add(id)
  }
  return released
}

/**
 * Revisión diaria de las fundadoras que terminaron sus 30 días (pedido del dueño, docs/296):
 * se anota en `app_metadata.founder_grant` si conservó su lugar o lo liberó (`seat`, `recipes`,
 * `reviewed_at`), una sola vez, y si lo liberó se avisa al dueño (correo y aparatos de /admin).
 * Va antes de `runPendingFounderGrants`, para que el lugar pase el mismo día a la siguiente cuenta.
 * La persona no recibe nada aparte: su plan vence a los 30 días igual que el de todas.
 */
export async function runFounderSeatReviews(now = Date.now()): Promise<{ reviewed: number; released: number }> {
  const admin = getSupabaseAdminClient()
  const pending: { id: string; email?: string; meta: Record<string, unknown>; grant: { at: string; ordinal?: number } }[] = []
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 })
    if (error) throw error
    for (const u of data.users) {
      const meta = (u.app_metadata || {}) as Record<string, unknown>
      const grant = meta.founder_grant as { at?: string; ordinal?: number; reviewed_at?: string } | undefined
      if (!grant?.at || grant.reviewed_at || now < founderPeriodEnd(grant.at)) continue
      pending.push({ id: u.id, email: u.email, meta, grant: { at: grant.at, ordinal: grant.ordinal } })
    }
    if (data.users.length < 200) break
  }
  if (pending.length === 0) return { reviewed: 0, released: 0 }

  const counts = await founderRecipeCounts(pending.map((p) => [p.id, p.grant.at]))
  let released = 0
  for (const founder of pending) {
    const recipes = counts.get(founder.id) ?? 0
    const isReleased = founderSeatReleased({ grantedAt: founder.grant.at, recipesInPeriod: recipes, now })
    const { error } = await admin.auth.admin.updateUserById(founder.id, {
      app_metadata: {
        ...founder.meta,
        founder_grant: {
          ...(founder.meta.founder_grant as Record<string, unknown>),
          seat: isReleased ? "released" : "kept",
          recipes,
          reviewed_at: new Date(now).toISOString(),
        },
      },
    })
    // Sin la marca no se avisa: mañana se vuelve a intentar, y nunca sale dos veces.
    if (error) {
      console.error("[founder-grant] No se pudo anotar la revisión de la fundadora:", error)
      continue
    }
    if (!isReleased) continue
    released++
    const { data: profile } = await admin.from("profiles").select("full_name").eq("id", founder.id).maybeSingle()
    await sendOwnerNotification({
      topic: "referrals",
      subject: `Cocina fundadora #${founder.grant.ordinal ?? "?"} liberó su lugar (${recipes} de ${FOUNDER_PROGRAM.minRecipesToKeepSeat} recetas)`,
      rows: [
        ["Cuenta", founder.email],
        ["Nombre", profile?.full_name],
        ["Posición que tenía", founder.grant.ordinal ? `${founder.grant.ordinal} de ${FOUNDER_PROGRAM.maxAccounts}` : null],
        ["Recetas en sus 30 días", `${recipes} (mínimo ${FOUNDER_PROGRAM.minRecipesToKeepSeat})`],
        ["Período", `${hondurasTime(founder.grant.at)} → ${hondurasTime(new Date(founderPeriodEnd(founder.grant.at)).toISOString())}`],
      ],
      footnote: "Ya no cuenta entre las 100 cocinas fundadoras: su lugar pasa a la siguiente cuenta en la fila. Su plan vence igual que el de todas, al terminar los 30 días.",
      label: "fundadora liberó su lugar",
      url: adminAccountUrl({ userId: founder.id }),
    })
  }
  return { reviewed: pending.length, released }
}

/**
 * Revocar a una fundadora desde /admin (pedido del dueño, docs/396): deja de contar entre las 100
 * y su lugar pasa a la siguiente cuenta (la ruta corre después `runPendingFounderGrants`). Su
 * plan no cambia: conserva Chef Ejecutivo hasta el fin de sus 30 días, sin correo ni aviso.
 */
export async function revokeFounder(
  accountId: string,
  by: string,
  now = Date.now(),
): Promise<{ ok: true; ordinal: number | null; email: string | null } | { ok: false; reason: "not_found" | "not_revocable" | "error" }> {
  const admin = getSupabaseAdminClient()
  const { data, error } = await admin.auth.admin.getUserById(accountId)
  const user = data?.user
  if (error || !user) return { ok: false, reason: "not_found" }
  const meta = (user.app_metadata || {}) as Record<string, unknown>
  const next = revokedFounderGrant((meta.founder_grant as FounderGrantMeta | undefined) ?? {}, now, by)
  if (!next) return { ok: false, reason: "not_revocable" }
  const { error: updateError } = await admin.auth.admin.updateUserById(accountId, { app_metadata: { ...meta, founder_grant: next } })
  if (updateError) {
    console.error("[founder-grant] No se pudo revocar la fundadora:", updateError)
    return { ok: false, reason: "error" }
  }
  return { ok: true, ordinal: next.ordinal ?? null, email: user.email ?? null }
}

export type FounderGrantResult = FounderDecision & { ordinal?: number; planSlug?: string }

async function accountOrdinal(createdAt: string, accountId: string, now: number): Promise<number | null> {
  const admin = getSupabaseAdminClient()
  // Cuentas eliminadas no cuentan (docs/165): las borradas desde /admin ya no tienen fila;
  // las que pidieron su eliminación (30 días de gracia) se excluyen aquí.
  // Y solo las confirmadas (docs/201), sin las fundadoras que liberaron su lugar (docs/289).
  try {
    const [{ ids: confirmed, founders, revoked }, { data, error }] = await Promise.all([
      confirmedAccounts(),
      selectAll<{ id: string }>((from, to) =>
        admin.from("profiles").select("id").lte("created_at", createdAt).is("deletion_requested_at", null).order("created_at").range(from, to),
      ),
    ])
    if (error) throw error
    founders.delete(accountId)
    const released = await releasedFounderIds(founders, now)
    return (data ?? []).filter((p) => confirmed.has(p.id) && !released.has(p.id) && !revoked.has(p.id)).length
  } catch (error) {
    console.error("[founder-grant] No se pudo contar las cuentas:", error)
    return null
  }
}

export async function runFounderGrant(accountId: string, now = Date.now()): Promise<FounderGrantResult> {
  const admin = getSupabaseAdminClient()
  const [{ data: authData, error: authError }, { data: profile }, { data: planRow }] = await Promise.all([
    admin.auth.admin.getUserById(accountId),
    admin.from("profiles").select("created_at, full_name").eq("id", accountId).maybeSingle(),
    admin.from("account_plans").select("plan_slug, stripe_subscription_id").eq("account_id", accountId).maybeSingle(),
  ])
  const authUser = authData?.user
  if (authError || !authUser) return { action: "skip", reason: "before_program" }
  // Sin confirmar el correo todavía no es usuario: se le da cuando confirme (docs/201).
  if (!isConfirmedAccount(authUser)) return { action: "wait", waitMs: 60_000 }
  const createdAt = profile?.created_at || authUser.created_at
  // Atajos antes de contar posiciones (contar recorre todas las cuentas): ya la recibió o es
  // de antes del programa.
  if ((authUser.app_metadata as Record<string, unknown> | undefined)?.founder_grant) return { action: "skip", reason: "already_granted" }
  if (new Date(createdAt).getTime() < new Date(FOUNDER_PROGRAM.startsAt).getTime()) return { action: "skip", reason: "before_program" }
  const ordinal = await accountOrdinal(createdAt, accountId, now)
  if (ordinal === null) return { action: "wait", waitMs: 60_000 }

  const decision = founderDecision({
    accountCreatedAt: createdAt,
    ordinal,
    now,
    alreadyGranted: Boolean((authUser.app_metadata as Record<string, unknown> | undefined)?.founder_grant),
    currentPlanSlug: planRow?.plan_slug ?? null,
    hasStripeSubscription: Boolean(planRow?.stripe_subscription_id),
  })
  if (decision.action !== "grant") return { ...decision, ordinal }

  // 1) Plan, igual que /admin (sin tocar los negocios/cupos extra), con un cambio
  //    condicional que hace de candado: solo gana la llamada que encuentra la cuenta
  //    todavía en Foodie (o sin fila). docs/163: antes se leía la marca y luego se
  //    escribía, y 3 llamadas en el mismo segundo (pestañas abiertas, el minuto de espera
  //    que vence a la vez) pasaban las tres y mandaban 3 correos al dueño y 3 a la persona.
  const previousPlanSlug = planRow?.plan_slug || "foodie"
  const newPlan = {
    plan_slug: FOUNDER_PROGRAM.planSlug,
    plan_expires_at: decision.expiresAt,
    updated_at: new Date(now).toISOString(),
  }
  const claim = planRow
    ? await admin
        .from("account_plans")
        .update(newPlan)
        .eq("account_id", accountId)
        .eq("plan_slug", previousPlanSlug)
        .is("stripe_subscription_id", null)
        .select("account_id")
    : await admin.from("account_plans").insert({ account_id: accountId, ...newPlan }).select("account_id")
  if (claim.error) {
    // 23505: otra llamada creó la fila en el mismo instante, esa es la que avisa.
    if ((claim.error as { code?: string }).code === "23505") return { action: "skip", reason: "already_granted", ordinal }
    console.error("[founder-grant] No se pudo aplicar el plan:", claim.error)
    return { action: "wait", waitMs: 60_000, ordinal }
  }
  if (!claim.data || claim.data.length === 0) return { action: "skip", reason: "already_granted", ordinal }

  // 2) Marca "ya se dio" (una sola vez para siempre, aunque después vuelva a Foodie).
  const { error: markError } = await admin.auth.admin.updateUserById(accountId, {
    app_metadata: { ...(authUser.app_metadata || {}), founder_grant: { at: new Date(now).toISOString(), ordinal } },
  })
  if (markError) console.error("[founder-grant] No se pudo marcar la cuenta (el plan ya quedó aplicado):", markError)

  // 3) Avisos (best-effort: el plan ya quedó aplicado).
  const expiresAtUnixSeconds = Math.floor(new Date(decision.expiresAt).getTime() / 1000)
  try {
    await sendPlanChangedEmail({
      accountId,
      fromPlanSlug: previousPlanSlug,
      toPlanSlug: FOUNDER_PROGRAM.planSlug,
      nextChargeUnixSeconds: null,
      nextChargeAmountCents: null,
      expiresAtUnixSeconds,
      source: "admin",
    })
  } catch (error) {
    console.error("[founder-grant] Error mandando el correo de cambio de plan:", error)
  }
  await recordPlanChangeNotice({
    accountId,
    fromPlanSlug: previousPlanSlug,
    toPlanSlug: FOUNDER_PROGRAM.planSlug,
    amountCents: null,
    nextChargeUnixSeconds: null,
    expiresAtUnixSeconds,
    source: "admin",
    origin: "founder",
  })
  await sendOwnerNotification({
    topic: "referrals",
    subject: `Cocina fundadora #${ordinal} de ${FOUNDER_PROGRAM.maxAccounts}: Chef Ejecutivo por 1 mes`,
    rows: [
      ["Cuenta", authUser.email],
      ["Nombre", profile?.full_name],
      ["Posición", `${ordinal} de ${FOUNDER_PROGRAM.maxAccounts}`],
      ["Plan", `Chef Ejecutivo (antes: ${previousPlanSlug})`],
      ["Vence", hondurasTime(decision.expiresAt)],
      ["Quedan", `${Math.max(FOUNDER_PROGRAM.maxAccounts - ordinal, 0)} lugares`],
    ],
    footnote: "Asignado automáticamente por el programa de 100 cocinas fundadoras. Se puede cambiar o quitar en Cuentas y planes.",
    label: "fundadora automática",
    url: adminAccountUrl({ userId: accountId }),
  })

  return { ...decision, ordinal, planSlug: FOUNDER_PROGRAM.planSlug }
}

/**
 * Respaldo del cron diario: cuentas del programa que no abrieron la app después del
 * minuto (la activación normal la dispara el Dashboard). Idempotente.
 */
export async function runPendingFounderGrants(now = Date.now()): Promise<{ checked: number; granted: number }> {
  const admin = getSupabaseAdminClient()
  const { data, error } = await admin
    .from("profiles")
    .select("id, created_at")
    .gte("created_at", new Date(FOUNDER_PROGRAM.startsAt).toISOString())
    .lte("created_at", new Date(now - FOUNDER_PROGRAM.delayMs).toISOString())
    .order("created_at", { ascending: true })
  if (error) throw error
  let granted = 0
  for (const row of data ?? []) {
    const result = await runFounderGrant(row.id, now)
    if (result.action === "grant") granted++
    if (result.action === "skip" && result.reason === "over_limit") break
  }
  return { checked: data?.length ?? 0, granted }
}

export type FounderRow = {
  id: string
  email: string | null
  /** docs/457: su suscripción terminó y ya no tiene precio de fundadora. */
  priceLost?: boolean
  name: string | null
  ordinal: number | null
  grantedAt: string
  periodEnd: string
  recipes: number
  status: FounderStatus
  holdsSeat: boolean
  planSlug: string | null
  planExpiresAt: string | null
  revokedAt: string | null
  revokedBy: string | null
}

/**
 * /admin → Personas → Fundadoras (docs/396): todas las cuentas que recibieron el programa, con
 * sus recetas dentro de sus 30 días, si siguen ocupando lugar y en qué está cada una. Primero las
 * que esperan la revisión diaria; después, la más reciente primero.
 */
export async function listFounders(now = Date.now()): Promise<FounderRow[]> {
  const admin = getSupabaseAdminClient()
  const founders: { id: string; email: string | null; grant: FounderGrantMeta & { at: string } }[] = []
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 })
    if (error) throw error
    for (const u of data.users) {
      const grant = (u.app_metadata as Record<string, unknown> | undefined)?.founder_grant as FounderGrantMeta | undefined
      if (grant?.at) founders.push({ id: u.id, email: u.email ?? null, grant: grant as FounderGrantMeta & { at: string } })
    }
    if (data.users.length < 200) break
  }
  if (founders.length === 0) return []
  const ids = founders.map((f) => f.id)
  const [counts, profiles, plans] = await Promise.all([
    founderRecipeCounts(founders.map((f) => [f.id, f.grant.at])),
    admin.from("profiles").select("id, full_name, deletion_requested_at").in("id", ids),
    admin.from("account_plans").select("account_id, plan_slug, plan_expires_at").in("account_id", ids),
  ])
  const profileRows = (profiles.data ?? []) as { id: string; full_name: string | null; deletion_requested_at: string | null }[]
  const nameOf = new Map(profileRows.map((p) => [p.id, p.full_name]))
  // Pidió eliminar su cuenta: ya no ocupa lugar (docs/404), igual que en accountOrdinal.
  const deletedIds = new Set(profileRows.filter((p) => p.deletion_requested_at).map((p) => p.id))
  const planOf = new Map(((plans.data ?? []) as { account_id: string; plan_slug: string | null; plan_expires_at: string | null }[]).map((p) => [p.account_id, p]))
  const rows: FounderRow[] = founders.map(({ id, email, grant }) => {
    const recipes = grant.seat ? (grant.recipes ?? counts.get(id) ?? 0) : (counts.get(id) ?? 0)
    return {
      id,
      email,
      priceLost: Boolean(grant.price_lost_at),
      name: nameOf.get(id) ?? null,
      ordinal: grant.ordinal ?? null,
      grantedAt: grant.at,
      periodEnd: new Date(founderPeriodEnd(grant.at)).toISOString(),
      recipes,
      status: founderStatus(grant, now, { deleted: deletedIds.has(id) }),
      holdsSeat: founderHoldsSeat(grant, recipes, now, { deleted: deletedIds.has(id) }),
      planSlug: planOf.get(id)?.plan_slug ?? null,
      planExpiresAt: planOf.get(id)?.plan_expires_at ?? null,
      revokedAt: grant.revoked_at ?? null,
      revokedBy: grant.revoked_by ?? null,
    }
  })
  return sortFounderRows(rows)
}

export function sortFounderRows(rows: FounderRow[]): FounderRow[] {
  return [...rows].sort((a, b) => Number(b.status === "to_review") - Number(a.status === "to_review") || b.grantedAt.localeCompare(a.grantedAt))
}

/**
 * Al borrar una cuenta (ella misma o /admin, pedido del dueño, docs/404): si era fundadora con
 * lugar, el lugar pasa en el momento a la siguiente cuenta, sin esperar la tarea diaria (que de
 * todos modos lo haría, también para las borradas antes de este cambio). Nunca rompe el borrado.
 */
export async function passFounderSeatOn(appMetadata: Record<string, unknown> | undefined | null): Promise<number> {
  const grant = appMetadata?.founder_grant as FounderGrantMeta | undefined
  if (!grant?.at || grant.seat === "revoked" || grant.seat === "released") return 0
  try {
    return (await runPendingFounderGrants()).granted
  } catch (error) {
    console.error("[founder-grant] No se pudo pasar el lugar de la fundadora borrada:", error)
    return 0
  }
}

/**
 * ¿Esta cuenta paga precio de fundadora? (decisión del dueño, docs/454). Lee su marca de fundadora
 * y, si su lugar no está resuelto todavía, cuenta sus recetas del período.
 */
export async function hasFounderPrice(accountId: string, appMetadata: Record<string, unknown> | undefined | null): Promise<boolean> {
  const grant = ((appMetadata || {}) as { founder_grant?: FounderGrantMeta }).founder_grant
  if (!grant?.at || grant.seat) return founderDiscountEligible(grant ?? {}, 0)
  // Si no se pueden contar sus recetas, el pago sigue con el precio de lista (nunca se cae).
  const counts = await founderRecipeCounts([[accountId, grant.at]]).catch(() => null)
  return counts ? founderDiscountEligible(grant, counts.get(accountId) ?? 0) : false
}

/**
 * docs/457: terminó la suscripción de una fundadora con precio especial → lo pierde (se anota una
 * sola vez en `founder_grant.price_lost_at`). Nunca toca a quien no es fundadora.
 */
export async function markFounderPriceLost(accountId: string, at = new Date().toISOString()): Promise<boolean> {
  const admin = getSupabaseAdminClient()
  const { data, error } = await admin.auth.admin.getUserById(accountId)
  if (error || !data?.user) return false
  const meta = (data.user.app_metadata || {}) as Record<string, unknown>
  const grant = meta.founder_grant as FounderGrantMeta | undefined
  if (!grant?.at || grant.price_lost_at) return false
  const { error: updateError } = await admin.auth.admin.updateUserById(accountId, {
    app_metadata: { ...meta, founder_grant: { ...grant, price_lost_at: at } },
  })
  return !updateError
}

/** Lo que paga al mes por un plan: el precio de lista o el de fundadora. */
export async function monthlyChargeCents(accountId: string, appMetadata: Record<string, unknown> | undefined | null, listCents: number): Promise<number> {
  return (await hasFounderPrice(accountId, appMetadata)) ? founderPriceCents(listCents) : listCents
}

/**
 * Tarea diaria (docs/454): a la fundadora que conservó su lugar y ya paga una suscripción se le
 * baja el monto al precio de fundadora, sin prorrateo (rige desde el siguiente cobro). Nunca sube
 * un monto y no toca a nadie más.
 */
export async function runFounderPricing(now = Date.now()): Promise<{ checked: number; repriced: number }> {
  if (!isStripeConfigured()) return { checked: 0, repriced: 0 }
  const eligible = (await listFounders(now)).filter((r) => !r.priceLost && (r.status === "kept" || (r.holdsSeat && r.recipes >= FOUNDER_PROGRAM.minRecipesToKeepSeat)))
  if (eligible.length === 0) return { checked: 0, repriced: 0 }
  const { data, error } = await getSupabaseAdminClient()
    .from("account_plans")
    .select("account_id, plan_slug, stripe_subscription_id")
    .in("account_id", eligible.map((r) => r.id))
  if (error) throw error
  const stripe = getStripeClient()
  let checked = 0
  let repriced = 0
  for (const row of (data ?? []) as { account_id: string; plan_slug: string | null; stripe_subscription_id: string | null }[]) {
    if (!row.stripe_subscription_id) continue
    const subscription = await stripe.subscriptions.retrieve(row.stripe_subscription_id).catch(() => null)
    const item = subscription?.items.data[0]
    if (!subscription || !item || !["active", "trialing", "past_due"].includes(subscription.status)) continue
    checked++
    const slug = (subscription.metadata?.planSlug as string | undefined) || row.plan_slug
    const plan = slug ? getPlanBySlug(slug) : null
    if (!plan || plan.slug !== slug || plan.priceUsdCents <= 0) continue
    // docs/457: en un plan anual, el precio de fundadora del mes por 10.
    const interval = intervalOfPrice(item.price.recurring)
    const current = typeof item.price.unit_amount === "number" ? item.price.unit_amount : null
    const target = periodChargeCents(founderPriceCents(plan.priceUsdCents), interval)
    const amount = current !== null && current > target ? target : null
    if (amount === null) continue
    await stripe.subscriptions.update(subscription.id, {
      items: [{ id: item.id, price_data: { currency: "usd", product: typeof item.price.product === "string" ? item.price.product : await getOrCreateSubscriptionProductId(), unit_amount: amount, recurring: { interval } } }],
      proration_behavior: "none",
    })
    repriced++
  }
  return { checked, repriced }
}
