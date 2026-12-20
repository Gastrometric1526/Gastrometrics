/**
 * Junta de una sola vez todo lo que necesita `lib/admin/pulse.ts` (docs/451). Todas las cifras
 * del pulso salen de esta lectura: no volver a contar cuentas o actividad por separado.
 * Solo del lado del servidor, con la llave de servicio.
 */

import { getSupabaseAdminClient } from "@/lib/supabase/admin"
import { selectAll } from "@/lib/admin/select-all"
import { loadAdminMetricAccounts } from "@/lib/admin-metric-accounts"
import { isConfirmedAccount } from "@/lib/admin/confirmed-accounts"
import { exampleNamesFor } from "@/lib/example-seed"
import { isPosRow } from "@/lib/pos-rows"
import { parseReviewMessage } from "@/lib/reviews"
import { channelOf, type ChainStep, type PulseAccount, type PulseEvent, type PulseInput } from "@/lib/admin/pulse"
import { sanitizeAcquisition } from "@/lib/acquisition"

type Row = { owner_id: string; created_at: string }
type Query = {
  select: (c: string) => Query
  not: (c: string, op: string, v: string) => Query
  order: (c: string) => Query
  range: (a: number, b: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>
}

/** Actividad que hace falta: 12 semanas de evolución y las reglas de «en riesgo» (60 días). */
const ACTIVITY_DAYS = 91

export async function loadPulseInput(): Promise<PulseInput> {
  const admin = getSupabaseAdminClient()
  const since = new Date(Date.now() - ACTIVITY_DAYS * 86_400_000).toISOString()
  const owned = (table: string, hideExamples?: "recipes" | "ingredients") =>
    selectAll<Row & { id: string }>((from, to) => {
      let q = (admin.from(table as "recipes") as unknown as Query).select("id, owner_id, created_at")
      if (hideExamples) q = q.not("name", "in", exampleNamesFor(hideExamples))
      return q.order("created_at").order("id").range(from, to) as never
    })

  const [metric, profiles, plans, activity, feedback, ingredients, recipes, menus, orders, inventory, sales, invoices, pos] = await Promise.all([
    loadAdminMetricAccounts(admin),
    selectAll<{ id: string; full_name: string | null; nationality: string | null; business_type: string | null }>((from, to) =>
      admin.from("profiles").select("id, full_name, nationality, business_type").order("id").range(from, to) as never,
    ),
    selectAll<{ account_id: string; plan_slug: string | null; plan_expires_at: string | null }>((from, to) =>
      admin.from("account_plans").select("account_id, plan_slug, plan_expires_at").order("account_id").range(from, to),
    ),
    selectAll<{ user_id: string; module: string; action: string; created_at: string }>((from, to) =>
      admin.from("activity_log").select("user_id, module, action, created_at").gte("created_at", since).order("id").range(from, to),
    ),
    selectAll<{ user_email: string | null; message: string | null; created_at: string }>((from, to) =>
      (admin.from("feedback") as unknown as Query).select("*").order("created_at").order("id").range(from, to) as never,
    ),
    owned("ingredients", "ingredients"),
    owned("recipes", "recipes"),
    owned("menus"),
    owned("purchase_orders"),
    owned("inventory_items"),
    owned("sales_imports"),
    owned("invoices"),
    owned("pos_data"),
  ])
  for (const r of [profiles, plans, activity, ingredients, recipes]) if (r.error) throw r.error

  const usersMeta = new Map<string, { acquisition: unknown; referral: unknown }>()
  let unconfirmed = 0
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 })
    if (error) throw error
    for (const u of data.users) {
      if (isConfirmedAccount(u)) usersMeta.set(u.id, { acquisition: u.user_metadata?.acquisition, referral: u.app_metadata?.referral })
      else unconfirmed++
    }
    if (data.users.length < 200) break
  }

  const has = new Map<string, Set<ChainStep>>()
  const mark = (id: string | null, step: ChainStep) => {
    if (!id) return
    ;(has.get(id) ?? has.set(id, new Set()).get(id)!).add(step)
  }
  const count = (rows: Row[]) => {
    const m = new Map<string, number>()
    for (const r of rows) m.set(r.owner_id, (m.get(r.owner_id) ?? 0) + 1)
    return m
  }
  const lists: [ChainStep, (Row & { id: string })[]][] = [
    ["ingredients", ingredients.data ?? []],
    ["recipes", recipes.data ?? []],
    ["menus", menus.data ?? []],
    ["orders", orders.data ?? []],
    ["inventory", inventory.data ?? []],
    ["sales", [...(sales.data ?? []), ...(invoices.data ?? []), ...(pos.data ?? []).filter((r) => isPosRow(String(r.id)))]],
  ]
  for (const [step, rows] of lists) for (const r of rows) mark(r.owner_id, step)
  const events: PulseEvent[] = (activity.data ?? []).map((a) => ({ userId: a.user_id, module: a.module, action: a.action, at: a.created_at }))
  // MEP y Reportes no guardan nada propio: cuenta haberlos abierto.
  for (const e of events) {
    if (e.module === "mep") mark(e.userId, "mep")
    if (e.module === "estadisticas" && e.action === "entered") mark(e.userId, "reports")
  }

  const firstIngredient = new Map<string, string>()
  for (const r of ingredients.data ?? []) if (!firstIngredient.has(r.owner_id)) firstIngredient.set(r.owner_id, r.created_at)
  const ratingByEmail = new Map<string, number>()
  for (const f of feedback.data ?? []) {
    const score = parseReviewMessage(f.message ?? "").score
    if (score !== null && f.user_email) ratingByEmail.set(f.user_email.toLowerCase(), score)
  }
  const profileById = new Map((profiles.data ?? []).map((p) => [p.id, p]))
  const planById = new Map((plans.data ?? []).map((p) => [p.account_id, p]))
  const ingredientCount = count(ingredients.data ?? [])
  const recipeCount = count(recipes.data ?? [])

  const accounts: PulseAccount[] = metric.map((m) => {
    const profile = profileById.get(m.id)
    const plan = planById.get(m.id)
    const email = m.email.toLowerCase()
    const expired = !!plan?.plan_expires_at && Date.parse(plan.plan_expires_at) < Date.now()
    return {
      id: m.id,
      email: m.email,
      name: profile?.full_name ?? null,
      createdAt: m.createdAt,
      internal: m.internal,
      country: profile?.nationality ?? null,
      businessType: profile?.business_type ?? null,
      plan: expired ? "foodie" : plan?.plan_slug || "foodie",
      planExpiresAt: expired ? null : (plan?.plan_expires_at ?? null),
      paying: m.paying,
      channel: channelOf(sanitizeAcquisition(usersMeta.get(m.id)?.acquisition), !!usersMeta.get(m.id)?.referral),
      ingredients: ingredientCount.get(m.id) ?? 0,
      recipes: recipeCount.get(m.id) ?? 0,
      firstIngredientAt: firstIngredient.get(m.id) ?? null,
      firstCostAt: m.firstCostAt,
      rating: ratingByEmail.get(email) ?? null,
      has: [...(has.get(m.id) ?? [])],
    }
  })
  return { accounts, unconfirmed, events }
}
