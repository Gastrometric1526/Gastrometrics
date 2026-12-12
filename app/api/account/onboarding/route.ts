import { NextResponse } from "next/server"
import { getSupabaseServerClient } from "@/lib/supabase/server"
import { getSupabaseAdminClient } from "@/lib/supabase/admin"
import { exampleNamesFor } from "@/lib/example-seed"
import { onboardingState, welcomeDue } from "@/lib/onboarding"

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
  if (!user) return NextResponse.json({ due: false, known: false })
  const state = onboardingState(user.user_metadata as Record<string, unknown> | undefined)
  if (state) return NextResponse.json({ due: false, known: true })
  try {
    const admin = getSupabaseAdminClient()
    const [ingredients, recipes, businesses, membership] = await Promise.all([
      admin.from("ingredients").select("name").eq("owner_id", user.id).not("name", "in", exampleNamesFor("ingredients")).limit(1),
      admin.from("recipes").select("name").eq("owner_id", user.id).not("name", "in", exampleNamesFor("recipes")).limit(1),
      admin.from("businesses").select("id", { count: "exact", head: true }).eq("owner_id", user.id),
      admin.from("team_members").select("id", { count: "exact", head: true }).eq("invited_user_id", user.id),
    ])
    if (ingredients.error || recipes.error || businesses.error || membership.error) throw ingredients.error || recipes.error || businesses.error || membership.error
    const due = welcomeDue({
      state,
      member: (membership.count ?? 0) > 0,
      ingredients: ingredients.data ?? [],
      recipes: recipes.data ?? [],
      businesses: businesses.count ?? 0,
    })
    return NextResponse.json({ due, known: true })
  } catch (error) {
    console.error("[api/account/onboarding] No se pudo revisar la bienvenida:", error)
    return NextResponse.json({ due: false, known: false })
  }
}
