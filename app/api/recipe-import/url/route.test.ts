import { beforeEach, describe, expect, it, vi } from "vitest"

/**
 * Importar receta desde un enlace (docs/393, docs/398): sesión, topes, cuota mensual por plan,
 * varias recetas y errores con código. Sin red ni base.
 */
const state = vi.hoisted(() => ({
  user: null as null | { id: string },
  fetch: vi.fn(),
  billing: { accountId: "owner", planSlug: "foodie" } as null | { accountId: string; planSlug: string },
  reserve: vi.fn(),
  commit: vi.fn(),
  release: vi.fn(),
  used: vi.fn(),
  durable: vi.fn(),
}))

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServerClient: () => ({ auth: { getUser: async () => ({ data: { user: state.user } }) } }),
}))
vi.mock("@/lib/safe-fetch", async (original) => ({ ...(await original<typeof import("@/lib/safe-fetch")>()), safeFetchHtml: state.fetch }))
vi.mock("@/lib/services/url-import-quota", () => ({
  billingAccountFor: async () => state.billing,
  reserveUrlImport: state.reserve,
  commitUrlImport: state.commit,
  releaseUrlImport: state.release,
  urlImportsUsed: state.used,
}))
vi.mock("@/lib/durable-rate-limit", () => ({ durableRecordFailure: state.durable }))

import { GET, POST } from "./route"
import { SafeFetchError } from "@/lib/safe-fetch"

let ip = 0
const send = (body: unknown, from = `10.9.0.${++ip}`) =>
  POST(new Request("http://localhost/api/recipe-import/url", { method: "POST", headers: { "x-forwarded-for": from }, body: JSON.stringify(body) }))

const ld = (o: unknown) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`
const RECIPE = { "@type": "Recipe", name: "Arroz", recipeYield: "4", author: { name: "Ana" }, recipeIngredient: ["500 g de arroz", "1 l de caldo"], recipeInstructions: ["Cocinar"] }
const RECIPE_PAGE = ld(RECIPE)
const KEY = "8a6e0f5e-3b1d-4c55-9a1e-0f6f2c1d9b10"

beforeEach(() => {
  state.user = null
  state.billing = { accountId: "owner", planSlug: "foodie" }
  state.fetch.mockReset()
  state.reserve.mockReset().mockResolvedValue({ state: "ok", used: 0 })
  state.commit.mockReset().mockResolvedValue(1)
  state.release.mockReset().mockResolvedValue(undefined)
  state.used.mockReset().mockResolvedValue(0)
  state.durable.mockReset().mockResolvedValue(0)
})

describe("POST /api/recipe-import/url", () => {
  it("sin sesión no baja nada", async () => {
    const res = await send({ url: "https://recetas.example/arroz" })
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ code: "auth", charged: false })
    expect(state.fetch).not.toHaveBeenCalled()
  })

  it("con sesión devuelve las recetas como texto, con su origen, y cuenta una lectura", async () => {
    state.user = { id: "u-ok" }
    state.fetch.mockResolvedValue({ url: "https://recetas.example/arroz", html: RECIPE_PAGE })
    const res = await send({ url: "recetas.example/arroz", language: "es", key: KEY })
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.source).toBe("jsonld")
    expect(data.text).toContain("Ingredientes:")
    expect(data.recipes).toHaveLength(1)
    expect(data.recipes[0]).toMatchObject({ name: "Arroz", author: "Ana" })
    expect(data.url).toBe("https://recetas.example/arroz")
    expect(data.quota).toEqual({ used: 1, limit: 3 })
    expect(state.fetch).toHaveBeenCalledWith("https://recetas.example/arroz") // sin esquema: https
    expect(state.reserve).toHaveBeenCalledWith(expect.objectContaining({ key: KEY, accountId: "owner", requesterId: "u-ok", month: expect.stringMatching(/^\d{4}-\d{2}$/), fingerprint: expect.stringMatching(/^[0-9a-f]{64}$/), claimId: expect.any(String), limit: 3 }))
    expect(state.commit).toHaveBeenCalledWith(expect.objectContaining({ key: KEY, accountId: "owner" }), expect.objectContaining({ recipes: expect.any(Array) }))
  })

  it("un enlace http se lee como https", async () => {
    state.user = { id: "u-http" }
    state.fetch.mockResolvedValue({ url: "https://recetas.example/a", html: RECIPE_PAGE })
    await send({ url: "http://recetas.example/a" })
    expect(state.fetch).toHaveBeenCalledWith("https://recetas.example/a")
  })

  it("varias recetas: devuelve todas para elegir, con una sola lectura contada", async () => {
    state.user = { id: "u-many" }
    state.fetch.mockResolvedValue({ url: "x", html: ld([RECIPE, { ...RECIPE, name: "Frijoles" }]) })
    const data = await (await send({ url: "https://recetas.example/a" })).json()
    expect(data.recipes.map((r: { name: string }) => r.name)).toEqual(["Arroz", "Frijoles"])
    expect(data.recipes[1].text).toContain("Frijoles")
    expect(state.commit).toHaveBeenCalledTimes(1)
  })

  it("con el tope del mes no baja la página y dice cuándo vuelve", async () => {
    state.user = { id: "u-limit" }
    state.reserve.mockResolvedValue({ state: "limit", used: 3 })
    const res = await send({ url: "https://recetas.example/a" })
    expect(res.status).toBe(429)
    const data = await res.json()
    expect(data).toMatchObject({ code: "quota_reached", charged: false, limit: 3, used: 3 })
    expect(data.resetsAt).toMatch(/T00:00:00.000Z$/)
    expect(state.fetch).not.toHaveBeenCalled()
  })

  it("Sous Chef y Chef Ejecutivo no tienen tope (pero la lectura se registra)", async () => {
    state.user = { id: "u-sous" }
    state.billing = { accountId: "owner", planSlug: "sous-chef" }
    state.fetch.mockResolvedValue({ url: "x", html: RECIPE_PAGE })
    const data = await (await send({ url: "https://recetas.example/a" })).json()
    expect(state.reserve.mock.calls[0][0].limit).toBeNull()
    expect(data.quota).toEqual({ used: 1, limit: null })
  })

  it("otra lectura en curso de la misma cuenta: espera", async () => {
    state.user = { id: "u-busy" }
    state.reserve.mockResolvedValue({ state: "busy", used: 1 })
    const res = await send({ url: "https://recetas.example/a" })
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({ code: "busy", charged: false })
  })

  it("la misma llave ya confirmada no vuelve a contar", async () => {
    state.user = { id: "u-again" }
    state.reserve.mockResolvedValue({ state: "done", used: 2, result: { source: "jsonld", recipes: [{ name: "Arroz", text: "cached" }], text: "cached" } })
    state.fetch.mockResolvedValue({ url: "x", html: RECIPE_PAGE })
    const res = await send({ url: "https://recetas.example/a", key: KEY })
    expect(res.status).toBe(200)
    expect((await res.json()).text).toBe("cached")
    expect(state.fetch).not.toHaveBeenCalled()
    expect(state.commit).not.toHaveBeenCalled()
  })

  it("sin la migración 0055 no importa sin cuota", async () => {
    state.user = { id: "u-nomig" }
    state.reserve.mockResolvedValue({ state: "unavailable", used: null })
    state.fetch.mockResolvedValue({ url: "x", html: RECIPE_PAGE })
    const res = await send({ url: "https://recetas.example/a" })
    expect(res.status).toBe(503)
    expect((await res.json()).code).toBe("quota_unavailable")
    expect(state.fetch).not.toHaveBeenCalled()
  })

  it("rechaza reutilizar llave para otra lectura sin descargar", async () => {
    state.user = { id: "u-conflict" }
    state.reserve.mockResolvedValue({ state: "conflict", used: null })
    const res = await send({ url: "https://recetas.example/a", key: KEY })
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ code: "request_conflict" })
    expect(state.fetch).not.toHaveBeenCalled()
  })

  it("sin acceso vigente no reserva ni descarga", async () => {
    state.user = { id: "u-denied" }
    state.billing = null
    const res = await send({ url: "https://recetas.example/a", businessId: "b-locked" })
    expect(res.status).toBe(403)
    expect(state.reserve).not.toHaveBeenCalled()
    expect(state.fetch).not.toHaveBeenCalled()
  })

  it("si falla la confirmación no entrega ni afirma que no cobró", async () => {
    state.user = { id: "u-unconfirmed" }
    state.fetch.mockResolvedValue({ url: "x", html: RECIPE_PAGE })
    state.commit.mockResolvedValue(null)
    const res = await send({ url: "https://recetas.example/a", key: KEY })
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ code: "quota_unavailable", charged: null })
    expect(state.release).toHaveBeenCalled()
  })

  it("vincula URL canónica e idioma al identificador de lectura", async () => {
    state.user = { id: "u-fingerprint" }
    state.reserve.mockResolvedValue({ state: "conflict", used: null })
    await send({ url: "http://recetas.example/a#first", language: "es", key: KEY })
    await send({ url: "https://recetas.example/a#second", language: "es", key: KEY })
    await send({ url: "https://recetas.example/b", language: "es", key: KEY })
    await send({ url: "https://recetas.example/a", language: "en", key: KEY })
    const hashes = state.reserve.mock.calls.map(([r]) => r.fingerprint)
    expect(hashes[0]).toBe(hashes[1])
    expect(hashes[0]).not.toBe(hashes[2])
    expect(hashes[0]).not.toBe(hashes[3])
  })

  it("topes técnicos por cuenta (5 por minuto, 30 por hora) guardados en la base", async () => {
    state.user = { id: "u-rate" }
    state.durable.mockImplementation(async (key: string) => (key.includes(":min:") ? 60 : 0))
    const res = await send({ url: "https://recetas.example/a" })
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({ code: "rate_limited", charged: false })
    const limits = state.durable.mock.calls.map((c) => c[1].maxAttempts).sort((a: number, b: number) => a - b)
    expect(limits).toEqual([5, 30])
    expect(state.reserve).not.toHaveBeenCalled()
  })

  it.each([
    ["blocked", 400, "blocked"],
    ["insecure", 400, "insecure"],
    ["invalid_url", 400, "invalid_url"],
    ["not_html", 422, "not_html"],
    ["too_large", 422, "too_large"],
    ["timeout", 502, "unreachable"],
    ["http_error", 502, "unreachable"],
  ] as const)("el error %s sale como código, suelta la reserva y no descuenta", async (error, status, code) => {
    state.user = { id: `u-err-${error}` }
    state.fetch.mockRejectedValue(new SafeFetchError(error))
    const res = await send({ url: "https://recetas.example/a", key: KEY })
    expect(res.status).toBe(status)
    expect(await res.json()).toEqual({ code, charged: false })
    expect(state.release).toHaveBeenCalledWith(expect.objectContaining({ key: KEY, accountId: "owner" }))
    expect(state.commit).not.toHaveBeenCalled()
  })

  it("una página sin receta no descuenta", async () => {
    state.user = { id: "u-norecipe" }
    state.fetch.mockResolvedValue({ url: "x", html: "<p>Hola</p>" })
    const res = await send({ url: "https://recetas.example/a" })
    expect(await res.json()).toEqual({ code: "no_recipe", charged: false })
    expect(state.commit).not.toHaveBeenCalled()
    expect(state.release).toHaveBeenCalled()
  })

  it("una receta de más de 200 líneas no se lee ni descuenta", async () => {
    state.user = { id: "u-big" }
    state.fetch.mockResolvedValue({ url: "x", html: ld({ ...RECIPE, recipeIngredient: Array.from({ length: 201 }, (_, i) => `${i} g de sal`) }) })
    const res = await send({ url: "https://recetas.example/a" })
    expect(await res.json()).toEqual({ code: "too_many_lines", charged: false })
    expect(state.commit).not.toHaveBeenCalled()
  })

  it("un enlace vacío o demasiado largo no reserva nada", async () => {
    state.user = { id: "u-empty" }
    expect((await send({ url: "" })).status).toBe(400)
    expect((await send({ url: `https://x.example/${"a".repeat(3000)}` })).status).toBe(400)
    expect(state.fetch).not.toHaveBeenCalled()
    expect(state.reserve).not.toHaveBeenCalled()
  })
})

describe("GET /api/recipe-import/url (cuántas quedan)", () => {
  it("sin sesión 401", async () => {
    expect((await GET(new Request("http://localhost/api/recipe-import/url"))).status).toBe(401)
  })
  it("da usadas y tope de la cuenta que paga", async () => {
    state.user = { id: "u-get" }
    state.used.mockResolvedValue(2)
    const res = await GET(new Request("http://localhost/api/recipe-import/url?business=b1"))
    expect(await res.json()).toEqual({ used: 2, limit: 3 })
  })
})
