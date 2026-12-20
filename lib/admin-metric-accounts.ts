/**
 * Cuentas para las métricas de /admin (docs/153), solo del lado del servidor: fecha de
 * alta (auth.users), si pagan hoy (plan de pago con suscripción real de Stripe, mismo
 * criterio que /api/admin/stats; los testers con plan regalado no cuentan) y su primer
 * costo (primera receta guardada con costo > 0, sin contar la receta de ejemplo que la
 * app sembraba con «Ver un ejemplo primero», quitado en docs/407; las cuentas viejas aún pueden tenerlos).
 *
 * Solo cuentas con el correo confirmado (docs/201): sin confirmar no son usuarios.
 */

import type { getSupabaseAdminClient } from "@/lib/supabase/admin"
import { fetchAllPages } from "@/lib/services/notify-reengagement"
import { selectAll } from "@/lib/admin/select-all"
import { plans as PLAN_CATALOG } from "@/lib/plans"
import type { MetricAccount } from "@/lib/activation-metrics"
import { isConfirmedAccount } from "@/lib/admin/confirmed-accounts"
import { listAdminMembers } from "@/lib/admin/members-server"
import { isPermanentAdmin } from "@/lib/admin/members"
import { isTesterEmail } from "@/lib/tester-allowlist"
import { campaignLabel, sanitizeAcquisition } from "@/lib/acquisition"

export interface AdminMetricAccount extends MetricAccount {
  email: string
  emailConfirmed: boolean
  /** Equipo de GastroMetrics o cuenta de prueba (docs/451): no cuenta en las cifras del negocio. */
  internal: boolean
  /** De qué campaña llegó (docs/383), p. ej. «google / costeo-dic26»; «(sin campaña)» si no. */
  campaign: string
}

// Nombres de la receta de ejemplo en los 6 idiomas ("Ejemplo: …", "示例：…")
const EXAMPLE_RECIPE = /^(Ejemplo|Example|Eksempel|Exemple|Exemplo|示例)\s*[:：]/

export async function loadAdminMetricAccounts(admin: ReturnType<typeof getSupabaseAdminClient>): Promise<AdminMetricAccount[]> {
  const users: { id: string; email: string; createdAt: string; emailConfirmed: boolean; campaign: string }[] = []
  for (let page = 1; ; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 })
    if (error) throw error
    for (const u of data.users) {
      if (!isConfirmedAccount(u)) continue
      users.push({ id: u.id, email: u.email || "", createdAt: u.created_at, emailConfirmed: true, campaign: campaignLabel(sanitizeAcquisition(u.user_metadata?.acquisition)) })
    }
    if (data.users.length < 200) break
  }

  const paidSlugs = new Set(PLAN_CATALOG.filter((p) => p.priceUsdCents > 0).map((p) => p.slug))
  const { data: plans, error: plansError } = await selectAll<{ account_id: string; plan_slug: string; stripe_subscription_id: string | null }>((from, to) =>
    admin.from("account_plans").select("account_id, plan_slug, stripe_subscription_id").order("account_id").range(from, to),
  )
  if (plansError) throw plansError
  const paying = new Set((plans ?? []).filter((p) => paidSlugs.has(p.plan_slug) && p.stripe_subscription_id).map((p) => p.account_id))

  const recipes = await fetchAllPages<{ owner_id: string; created_at: string; name: string; totalCost: unknown }>((from, to) =>
    admin.from("recipes").select("owner_id, created_at, name, totalCost:data->totalCost").order("created_at").range(from, to),
  )
  const firstCostAt = new Map<string, string>()
  for (const r of recipes) {
    if (firstCostAt.has(r.owner_id) || EXAMPLE_RECIPE.test(r.name ?? "")) continue
    if (Number(r.totalCost) > 0) firstCostAt.set(r.owner_id, r.created_at)
  }

  const staff = new Set((await listAdminMembers()).members.map((m) => m.email.toLowerCase()))
  const internal = (email: string) => staff.has(email.toLowerCase()) || isPermanentAdmin(email) || isTesterEmail(email)

  return users.map((u) => ({ ...u, internal: internal(u.email), paying: paying.has(u.id), firstCostAt: firstCostAt.get(u.id) ?? null }))
}

/** Las cuentas de las cifras del negocio: confirmadas y que no son del equipo ni de prueba (docs/451). */
export async function loadExternalMetricAccounts(admin: ReturnType<typeof getSupabaseAdminClient>): Promise<AdminMetricAccount[]> {
  return (await loadAdminMetricAccounts(admin)).filter((a) => !a.internal)
}
