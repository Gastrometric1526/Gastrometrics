import { NextResponse } from "next/server"
import { getSupabaseServerClient } from "@/lib/supabase/server"
import { parsePublicProductHint, publicProductUrl, type ProductHintResult } from "@/lib/barcode/public-product-hint"
import { reservePublicLookup } from "@/lib/barcode/public-product-rate"

export const dynamic = "force-dynamic"
const response = (value: ProductHintResult) => NextResponse.json(value, { headers: { "Cache-Control": "no-store" } })
const MAX_RESPONSE_BYTES = 48_000

async function boundedJSON(res: Response): Promise<unknown> {
  if (!res.body || Number(res.headers.get("content-length") || 0) > MAX_RESPONSE_BYTES) throw Error("size")
  const reader = res.body.getReader(), decoder = new TextDecoder()
  let bytes = 0, text = ""
  try {
    for (;;) {
      const item = await reader.read()
      if (item.done) break
      bytes += item.value.byteLength
      if (bytes > MAX_RESPONSE_BYTES) throw Error("size")
      text += decoder.decode(item.value, { stream: true })
    }
    return JSON.parse(text + decoder.decode())
  } finally { await reader.cancel().catch(() => {}) }
}

/** User explicitly opens creation for an unknown barcode. Authorization and
 * the tenant catalog precede external lookup. Provider receives GTIN only.
 * Keep disabled until the owner has reviewed terms/registered application use. */
export async function POST(request: Request) {
  try {
    const db = getSupabaseServerClient()
    const { data: { user }, error } = await db.auth.getUser()
    if (error || !user) return NextResponse.json({ error: "barcode_unauthenticated" }, { status: 401 })
    if (Number(request.headers.get("content-length") || 0) > 1024) return NextResponse.json({ error: "barcode_invalid_request" }, { status: 413 })
    const raw = await request.text()
    if (new TextEncoder().encode(raw).length > 1024) return NextResponse.json({ error: "barcode_invalid_request" }, { status: 413 })
    const body = JSON.parse(raw)
    if (!body || typeof body !== "object" || Array.isArray(body) || body.expectedUserId !== user.id ||
        !(body.businessId === null || typeof body.businessId === "string" && body.businessId.length > 0 && body.businessId.length <= 200) ||
        typeof body.canonical !== "string" || Object.keys(body).some(k => !["expectedUserId", "businessId", "canonical"].includes(k)))
      return NextResponse.json({ error: "barcode_invalid_request" }, { status: 400 })
    const url = publicProductUrl(body.canonical)
    if (!url) return NextResponse.json({ error: "barcode_invalid_identity" }, { status: 400 })
    if (process.env.OPEN_FOOD_FACTS_LOOKUP_ENABLED !== "true") return response({ status: "disabled" })
    const client = db as unknown as { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> }
    const local = await client.rpc("barcode_catalog", { p_request: { op: "resolve", context: "ingredients", businessId: body.businessId,
      identity: { kind: "gtin", canonical: body.canonical } } })
    if (local.error || !local.data || typeof local.data !== "object") return response({ status: "unavailable" })
    if ((local.data as { status?: unknown }).status !== "unknown") return response({ status: "already_linked" })
    if (!await reservePublicLookup(user.id)) return response({ status: "limited" })
    const res = await fetch(url.href, { method: "GET", headers: { "User-Agent": "GastroMetrics/1.0 (https://www.gastrometrics.org/contacto)", Accept: "application/json" },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(3200) })
    if (res.status === 429) return response({ status: "limited" })
    if (res.status === 404) return response({ status: "not_found" })
    if (!res.ok) return response({ status: "unavailable" })
    return response(parsePublicProductHint(await boundedJSON(res), body.canonical))
  } catch { return response({ status: "unavailable" }) }
}
