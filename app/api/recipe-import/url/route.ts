/**
 * Importar una receta desde un enlace (docs/393). Con sesión, la página se baja en el
 * servidor con `safeFetchHtml` (sin acceso a la red interna, 10 s, 2 MB, solo HTML), se
 * lee la receta (JSON-LD → microdata → texto) y se devuelve como TEXTO: el diálogo lo pasa
 * por el mismo lector que el texto pegado. Abierta en todos los planes y sin cuota
 * (docs/153); el uso lo registra el diálogo como lectura `kind: "url"`.
 *
 * Errores: solo un `code`; la pantalla muestra su texto traducido (docs/184).
 */

import { NextResponse } from "next/server"
import { getSupabaseServerClient } from "@/lib/supabase/server"
import { checkRateLimit, getClientIp } from "@/lib/rate-limit"
import { safeFetchHtml, SafeFetchError } from "@/lib/safe-fetch"
import { extractRecipeFromHtml, webRecipeText, type RecipeUrlErrorCode } from "@/lib/recipe-import/url-recipe"

export const runtime = "nodejs"

const LIMIT = { maxAttempts: 20, windowMs: 10 * 60_000, lockoutMs: 10 * 60_000 }
const LANGS = new Set(["es", "en", "da", "fr", "pt", "zh"])

const fail = (code: RecipeUrlErrorCode, status: number) => NextResponse.json({ code }, { status })

export async function POST(request: Request) {
  const {
    data: { user },
  } = await getSupabaseServerClient().auth.getUser()
  if (!user) return fail("auth", 401)

  // Por cuenta y por IP: nadie usa el servidor para bajar páginas en serie
  const byUser = checkRateLimit(`recipe-url:user:${user.id}`, LIMIT)
  const byIp = checkRateLimit(`recipe-url:ip:${getClientIp(request)}`, { ...LIMIT, maxAttempts: 40 })
  if (!byUser.allowed || !byIp.allowed) return fail("rate_limited", 429)

  let body: { url?: unknown; language?: unknown }
  try {
    body = await request.json()
  } catch {
    return fail("invalid_url", 400)
  }
  const raw = typeof body.url === "string" ? body.url.trim() : ""
  if (!raw || raw.length > 2048) return fail("invalid_url", 400)
  // «www.receta.com/…» sin http: se asume https
  const url = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`
  const language = typeof body.language === "string" && LANGS.has(body.language) ? body.language : "es"

  let html: string
  try {
    html = (await safeFetchHtml(url)).html
  } catch (error) {
    const code = error instanceof SafeFetchError ? error.code : "network"
    if (code === "invalid_url") return fail("invalid_url", 400)
    if (code === "blocked") return fail("blocked", 400)
    if (code === "not_html") return fail("not_html", 422)
    if (code === "too_large") return fail("too_large", 422)
    return fail("unreachable", 502)
  }

  const result = extractRecipeFromHtml(html)
  if (!result) return fail("no_recipe", 422)
  return NextResponse.json({
    text: webRecipeText(result, language),
    source: result.source,
    image: result.source === "text" ? "" : result.recipe.image,
  })
}
