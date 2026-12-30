import { NextResponse } from "next/server"
import { getSupabaseServerClient } from "@/lib/supabase/server"
import { getSupabaseAdminClient } from "@/lib/supabase/admin"
import { exampleNamesFor } from "@/lib/example-seed"
import { onboardingState, ONBOARDING_KEY, WELCOME_DECISION_VERSION } from "@/lib/onboarding"
import { chooseWelcomeTarget, eligibleWelcome, terminalWelcomeClosed, WELCOME_TERMINAL_EVENTS } from "@/lib/welcome-eligibility"
import { getPlanBySlug } from "@/lib/plans"
import { ownerTeamAccess } from "@/lib/team-owner-access"
import { lockedBusinessIds } from "@/lib/plan-locks"
import { SUBRECIPE_CLASSIFICATION } from "@/types/recipe"
import { isWelcomeEvent, welcomeEventName } from "@/lib/welcome-metrics"

// Lee la sesión en cada llamada (docs/386): nunca se arma de antemano en el build.
export const dynamic = "force-dynamic"

/**
 * ¿Le toca la bienvenida paso a paso antes del Dashboard? (pedido del dueño, docs/404). Se decide
 * aquí, con lo que la cuenta tiene guardado de verdad, y no con la caché del navegador: una caché
 * vacía o que todavía no cargó no puede mandar a la bienvenida a quien ya tiene recetas. Solo la
 * cuenta de la sesión; ante cualquier error, no. `known` dice si de verdad se pudo revisar: sin
 * sesión todavía (justo después de entrar) o con un error, el navegador vuelve a preguntar después.
 */
export async function GET() {
  const { data } = await getSupabaseServerClient().auth.getUser()
  const user = data.user
  const answer = (due: boolean, known: boolean, target?: ReturnType<typeof chooseWelcomeTarget>) => NextResponse.json({ due, known, ...(target ? { target } : {}) }, { headers: { "Cache-Control": "private, no-store" } })
  if (!user) return answer(false, false)
  const enabled = process.env.GM_WELCOME_REOFFER_ENABLED !== "false"
  const state = onboardingState(user.user_metadata)
  if (terminalWelcomeClosed(state, user.created_at, [], enabled)) return answer(false, true)
  try {
    const admin = getSupabaseAdminClient()
    const [recipes, businesses, membership, legacyMembership, history] = await Promise.all([
      admin.from("recipes").select("name").eq("owner_id", user.id).not("name", "in", exampleNamesFor("recipes")).limit(1),
      admin.from("businesses").select("id, name, created_at").eq("owner_id", user.id),
      admin.from("team_members").select("id").eq("invited_user_id", user.id).limit(1),
      admin.from("business_members").select("business_id").eq("user_id", user.id).neq("role", "owner").limit(1),
      admin.from("product_events").select("event_name, created_at").eq("business_id", user.id).in("event_name", [...WELCOME_TERMINAL_EVENTS]),
    ])
    if (recipes.error || businesses.error || membership.error || legacyMembership.error || history.error) throw recipes.error || businesses.error || membership.error || legacyMembership.error || history.error
    const owned = businesses.data ?? []
    const core = { state, createdAt: user.created_at, history: history.data ?? [], member: !!(membership.data?.length || legacyMembership.data?.length), recipes: recipes.data ?? [], ownBusinessCount: owned.length, operational: false, hasIngredients: false, enabled }
    if (!eligibleWelcome(core)) return answer(false, true)

    // Son consultas de existencia, no se cargan recetas, precios, ventas ni contenido de clientes.
    // La creación de un negocio/ingredientes no es prueba de actividad operativa.
    if (enabled) {
      const operations = await Promise.all([
        (admin as any).from("products").select("id").eq("owner_id", user.id).limit(1),
        admin.from("menus").select("id").eq("owner_id", user.id).limit(1),
        admin.from("purchase_orders").select("id").eq("owner_id", user.id).limit(1),
        admin.from("sales_imports").select("id").eq("owner_id", user.id).limit(1),
        admin.from("invoices").select("id").eq("owner_id", user.id).limit(1),
        admin.from("inventory_snapshots").select("id").eq("owner_id", user.id).limit(1),
        admin.from("pos_data").select("id").eq("owner_id", user.id).eq("kind", "order").limit(1),
        admin.from("activity_log").select("id").eq("user_id", user.id).in("module", ["menus", "mep", "ordenes_compra", "inventario", "ventas", "salon"]).in("action", ["created", "updated", "imported", "received", "returned"]).limit(1),
      ])
      if (operations.some(r => r.error)) throw operations.find(r => r.error)?.error
      if (operations.some(r => r.data?.length)) return answer(false, true)
    }

    // El alcance se decide con los mismos límites de /api/plan/locks; Foodie conserva
    // el negocio anterior permitido, pero no se crea uno nuevo ni se toca uno bloqueado.
    let locked = new Set<string>()
    if (enabled && owned.length) {
      const { data: plan, error } = await admin.from("account_plans").select("plan_slug, plan_expires_at, extra_businesses").eq("account_id", user.id).maybeSingle()
      if (error) throw error
      locked = new Set(lockedBusinessIds(owned, getPlanBySlug(ownerTeamAccess(plan).planSlug).maxBusinesses + (plan?.extra_businesses || 0)))
    }
    const active = enabled ? owned.filter(b => !locked.has(b.id)) : []
    const scopes: (string | null)[] = [null, ...active.map(b => b.id)]
    const reads = await Promise.all(scopes.map(scope => {
      const query = admin.from("ingredients").select("id").eq("owner_id", user.id).not("name", "in", exampleNamesFor("ingredients")).neq("category", SUBRECIPE_CLASSIFICATION)
      return (scope === null ? query.is("business_id", null) : query.eq("business_id", scope)).limit(1)
    }))
    if (reads.some(r => r.error)) throw reads.find(r => r.error)?.error
    const ingredients = new Set(scopes.filter((_,i) => !!reads[i].data?.length))
    const target = chooseWelcomeTarget(active, ingredients, locked)
    return answer(eligibleWelcome({ ...core, hasIngredients: ingredients.size > 0 }), true, target)
  } catch (error) {
    console.error("[api/account/onboarding] No se pudo revisar la bienvenida:", error)
    return answer(false, false)
  }
}

/**
 * Registra un paso de la bienvenida para medirla en /admin (docs/408): solo la cuenta de la
 * sesión, solo eventos de la lista y una vez por cuenta y evento. Nunca rompe la bienvenida.
 */
export async function POST(request: Request) {
  const supabase = getSupabaseServerClient()
  const { data } = await supabase.auth.getUser()
  const user = data.user
  if (!user) return NextResponse.json({ ok: false }, { status: 401 })
  const body = await request.json().catch(() => null)
  if (!isWelcomeEvent(body?.event)) return NextResponse.json({ ok: false }, { status: 400 })
  const eventName = welcomeEventName(body.event)
  const terminal = body.event === "v2:done" ? "done" : body.event === "v2:skipped" || body.event.startsWith("v2:skipped:") ? "skipped" : null
  if ((body.userId !== undefined || body.event.startsWith("v2:")) && body.userId !== user.id) return NextResponse.json({ ok: false }, { status: 409 })
  const previous = onboardingState(user.user_metadata)
  if (terminal === "skipped" && previous?.status === "done") return NextResponse.json({ ok: true })
  let persisted = !!terminal && previous?.status === terminal && previous.version === WELCOME_DECISION_VERSION
  if (terminal && !persisted) {
    try {
      const { error } = await supabase.auth.updateUser({ data: { [ONBOARDING_KEY]: { status: terminal, at: new Date().toISOString(), version: WELCOME_DECISION_VERSION } } })
      if (error) throw error
      persisted = true
    } catch (error) { console.error("[api/account/onboarding] No se pudo guardar la decisión:", error) }
  }
  try {
    const admin = getSupabaseAdminClient()
    const { count, error } = await admin
      .from("product_events")
      .select("id", { count: "exact", head: true })
      .eq("event_name", eventName)
      .eq("business_id", user.id)
    if (error) throw error
    if ((count ?? 0) === 0) {
      const { error: insertError } = await admin.from("product_events").insert({ event_name: eventName, business_id: user.id } as never) // product_events no está en types/database.ts
      if (insertError) throw insertError
    }
  } catch (error) {
    console.error("[api/account/onboarding] No se pudo registrar el paso:", error)
    if (terminal && !persisted) return NextResponse.json({ ok: false }, { status: 503 })
  }
  return NextResponse.json({ ok: true })
}
