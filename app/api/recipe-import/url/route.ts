/**
 * Importar una receta desde un enlace (docs/393, docs/398). Con sesión, la página se baja en el
 * servidor con `safeFetchHtml` (solo https al 443, sin acceso a la red interna, 10 s, 2 MB, 3
 * redirecciones, solo HTML), se leen TODAS sus recetas (JSON-LD → microdata → texto) y se
 * devuelven como texto: el diálogo deja elegir una y la pasa por el mismo lector que el texto
 * pegado.
 *
 * Cuota mensual por plan (docs/398, `URL_IMPORT_MONTHLY_LIMIT` en lib/plans.ts): por la cuenta
 * que paga, reservada antes de bajar la página y confirmada solo si se leyó una receta. Todo
 * error anterior a la confirmación responde `charged: false`. Si la cuota no se puede
 * comprobar, se detiene la lectura; un reintento identificado recupera la misma respuesta.
 *
 * Errores: solo un `code`; la pantalla muestra su texto traducido (docs/184).
 */

import { createHash, randomUUID } from "node:crypto"
import { NextResponse } from "next/server"
import { getSupabaseServerClient } from "@/lib/supabase/server"
import { checkRateLimit, getClientIp } from "@/lib/rate-limit"
import { durableRecordFailure } from "@/lib/durable-rate-limit"
import { checkUrl, safeFetchHtml, SafeFetchError } from "@/lib/safe-fetch"
import { extractRecipesFromHtml, recipeToText, type RecipeUrlErrorCode } from "@/lib/recipe-import/url-recipe"
import { nextMonthStart, quotaMonth, urlImportLimitFor } from "@/lib/url-import-quota"
import { billingAccountFor, commitUrlImport, releaseUrlImport, reserveUrlImport, urlImportsUsed } from "@/lib/services/url-import-quota"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** Tope por IP (en memoria) para que nadie use el servidor para bajar páginas en serie. */
const IP_LIMIT = { maxAttempts: 40, windowMs: 10 * 60_000, lockoutMs: 10 * 60_000 }
/** Topes técnicos por cuenta, guardados en la base (docs/398). */
const PER_MINUTE = { maxAttempts: 5, windowMs: 60_000, lockoutMs: 60_000 }
const PER_HOUR = { maxAttempts: 30, windowMs: 60 * 60_000, lockoutMs: 60 * 60_000 }
const LANGS = new Set(["es", "en", "da", "fr", "pt", "zh"])
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** Como mucho tantas recetas de una misma página para elegir. */
const MAX_CHOICES = 20

const fail = (code: RecipeUrlErrorCode, status: number, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ code, charged: false, ...extra }, { status })

async function sessionUser() {
  const {
    data: { user },
  } = await getSupabaseServerClient().auth.getUser()
  return user
}

export async function GET(request: Request) {
  const user = await sessionUser()
  if (!user) return fail("auth", 401)
  const business = new URL(request.url).searchParams.get("business")
  try {
    const billing = await billingAccountFor(user.id, business)
    if (!billing) return fail("access_denied", 403)
    const used = await urlImportsUsed(billing.accountId, quotaMonth())
    if (used === null) return fail("quota_unavailable", 503)
    return NextResponse.json({ used, limit: urlImportLimitFor(billing.planSlug) })
  } catch (error) {
    console.error("[recipe-import/url] No se pudo comprobar el acceso:", error)
    return fail("quota_unavailable", 503)
  }
}

export async function POST(request: Request) {
  const user = await sessionUser()
  if (!user) return fail("auth", 401)

  let body: { url?: unknown; language?: unknown; businessId?: unknown; key?: unknown }
  try {
    body = await request.json()
  } catch {
    return fail("invalid_url", 400)
  }
  const raw = typeof body.url === "string" ? body.url.trim() : ""
  if (!raw || raw.length > 2048) return fail("invalid_url", 400)
  // «www.receta.com/…» sin esquema, o con http: se lee por https (docs/398)
  const normalized = /^http:\/\//i.test(raw) ? `https://${raw.slice(7)}` : /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`
  let url: string
  try {
    const canonical = checkUrl(normalized)
    canonical.hash = "" // El fragmento no se envía al servidor HTTP.
    url = canonical.href
  } catch (error) {
    const code = error instanceof SafeFetchError ? error.code : "invalid_url"
    return fail(code === "blocked" || code === "insecure" ? code : "invalid_url", 400)
  }
  const language = typeof body.language === "string" && LANGS.has(body.language) ? body.language : "es"
  if (body.businessId != null && (typeof body.businessId !== "string" || !body.businessId || body.businessId.length > 64)) {
    return fail("access_denied", 403)
  }
  const businessId = typeof body.businessId === "string" ? body.businessId : null
  const key = typeof body.key === "string" && UUID.test(body.key) ? body.key : randomUUID()

  const byIp = checkRateLimit(`recipe-url:ip:${getClientIp(request)}`, IP_LIMIT)
  const [perMinute, perHour] = await Promise.all([
    durableRecordFailure(`recipe-url:min:${user.id}`, PER_MINUTE),
    durableRecordFailure(`recipe-url:hour:${user.id}`, PER_HOUR),
  ])
  if (!byIp.allowed || perMinute > 0 || perHour > 0) return fail("rate_limited", 429)

  let billing
  try {
    billing = await billingAccountFor(user.id, businessId)
  } catch (error) {
    console.error("[recipe-import/url] No se pudo comprobar el acceso:", error)
    return fail("quota_unavailable", 503)
  }
  if (!billing) return fail("access_denied", 403)
  const limit = urlImportLimitFor(billing.planSlug)
  const month = quotaMonth()
  const claim = {
    key,
    accountId: billing.accountId,
    requesterId: user.id,
    month,
    fingerprint: createHash("sha256").update(JSON.stringify([url, language])).digest("hex"),
    claimId: randomUUID(),
  }
  const reservation = await reserveUrlImport({ ...claim, limit })
  if (reservation.state === "limit") return fail("quota_reached", 429, { limit, used: reservation.used, resetsAt: nextMonthStart() })
  if (reservation.state === "busy") return fail("busy", 429)
  if (reservation.state === "conflict") return fail("request_conflict", 409)
  if (reservation.state === "unavailable") return fail("quota_unavailable", 503)
  if (reservation.state === "done") {
    // Solo se devuelve la respuesta que ya se contó, para la misma identidad y enlace.
    if (!reservation.result || !Array.isArray(reservation.result.recipes) || !reservation.result.recipes.length) {
      return fail("request_conflict", 409)
    }
    return NextResponse.json({ ...reservation.result, quota: { used: reservation.used, limit } })
  }
  const release = () => releaseUrlImport(claim)

  let page: { url: string; html: string }
  try {
    page = await safeFetchHtml(url)
  } catch (error) {
    await release()
    const code = error instanceof SafeFetchError ? error.code : "network"
    if (code === "invalid_url") return fail("invalid_url", 400)
    if (code === "blocked") return fail("blocked", 400)
    if (code === "insecure") return fail("insecure", 400)
    if (code === "not_html") return fail("not_html", 422)
    if (code === "too_large") return fail("too_large", 422)
    return fail("unreachable", 502)
  }

  try {
    const result = extractRecipesFromHtml(page.html)
    if (!result) {
      await release()
      return fail("no_recipe", 422)
    }
    if (result.source === "too_many_lines") {
      await release()
      return fail("too_many_lines", 422)
    }

    const recipes =
      result.source === "text"
        ? [{ name: "", yield: "", author: "", image: "", text: result.text }]
        : result.recipes.slice(0, MAX_CHOICES).map((r) => ({ name: r.name, yield: r.yield, author: r.author ?? "", image: r.image, text: recipeToText(r, language) }))

    const response = {
      source: result.source,
      url: page.url,
      recipes,
      // La primera, para quien todavía lee la respuesta anterior
      text: recipes[0].text,
      image: recipes[0].image,
    }
    const used = await commitUrlImport(claim, response)
    if (used === null) {
      // Una respuesta de base perdida puede haber confirmado el conteo. No afirmamos
      // que no se cobró; conservamos la misma llave en el cliente para recuperar la caché.
      await release()
      return fail("quota_unavailable", 503, { charged: null })
    }
    return NextResponse.json({ ...response, quota: { used, limit } })
  } catch (error) {
    console.error("[recipe-import/url] No se pudo completar la lectura:", error)
    await release()
    return fail("quota_unavailable", 503, { charged: null })
  }
}
