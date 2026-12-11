import { beforeEach, describe, expect, it, vi } from "vitest"

/** Importar receta desde un enlace (docs/393): sesión, límite de uso y errores con código. Sin red. */
const state = vi.hoisted(() => ({ user: null as null | { id: string }, fetch: vi.fn() }))

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServerClient: () => ({ auth: { getUser: async () => ({ data: { user: state.user } }) } }),
}))
vi.mock("@/lib/safe-fetch", async (original) => ({ ...(await original<typeof import("@/lib/safe-fetch")>()), safeFetchHtml: state.fetch }))

import { POST } from "./route"
import { SafeFetchError } from "@/lib/safe-fetch"

let ip = 0
const send = (body: unknown, from = `10.9.0.${++ip}`) =>
  POST(new Request("http://localhost/api/recipe-import/url", { method: "POST", headers: { "x-forwarded-for": from }, body: JSON.stringify(body) }))

const RECIPE_PAGE = `<script type="application/ld+json">{"@type":"Recipe","name":"Arroz","recipeYield":"4","recipeIngredient":["500 g de arroz","1 l de caldo"],"recipeInstructions":["Cocinar"]}</script>`

beforeEach(() => {
  state.user = null
  state.fetch.mockReset()
})

describe("POST /api/recipe-import/url", () => {
  it("sin sesión no baja nada", async () => {
    const res = await send({ url: "https://recetas.example/arroz" })
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ code: "auth" })
    expect(state.fetch).not.toHaveBeenCalled()
  })

  it("con sesión devuelve la receta como texto en el idioma de la persona", async () => {
    state.user = { id: "u-ok" }
    state.fetch.mockResolvedValue({ url: "https://recetas.example/arroz", html: RECIPE_PAGE })
    const res = await send({ url: "recetas.example/arroz", language: "es" })
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.source).toBe("jsonld")
    expect(data.text).toContain("Ingredientes:")
    expect(data.text).toContain("500 g de arroz")
    expect(state.fetch).toHaveBeenCalledWith("https://recetas.example/arroz") // sin http: se asume https
  })

  it("limita los pedidos por cuenta", async () => {
    state.user = { id: "u-limit" }
    state.fetch.mockResolvedValue({ url: "x", html: RECIPE_PAGE })
    const codes: number[] = []
    for (let i = 0; i < 22; i++) codes.push((await send({ url: "https://recetas.example/a" })).status)
    expect(codes.slice(0, 20).every((c) => c === 200)).toBe(true)
    expect(codes[20]).toBe(429)
    expect(await (await send({ url: "https://recetas.example/a" })).json()).toEqual({ code: "rate_limited" })
  })

  it("limita los pedidos por IP aunque cambie la cuenta", async () => {
    state.fetch.mockResolvedValue({ url: "x", html: RECIPE_PAGE })
    const statuses: number[] = []
    for (let i = 0; i < 41; i++) {
      state.user = { id: `u-ip-${i}` }
      statuses.push((await send({ url: "https://recetas.example/a" }, "10.8.8.8")).status)
    }
    expect(statuses[39]).toBe(200)
    expect(statuses[40]).toBe(429)
  })

  it.each([
    ["blocked", 400, "blocked"],
    ["invalid_url", 400, "invalid_url"],
    ["not_html", 422, "not_html"],
    ["too_large", 422, "too_large"],
    ["timeout", 502, "unreachable"],
    ["http_error", 502, "unreachable"],
  ] as const)("el error %s sale solo como código", async (error, status, code) => {
    state.user = { id: `u-err-${error}` }
    state.fetch.mockRejectedValue(new SafeFetchError(error))
    const res = await send({ url: "https://recetas.example/a" })
    expect(res.status).toBe(status)
    expect(await res.json()).toEqual({ code })
  })

  it("una página sin receta", async () => {
    state.user = { id: "u-norecipe" }
    state.fetch.mockResolvedValue({ url: "x", html: "<p>Hola</p>" })
    const res = await send({ url: "https://recetas.example/a" })
    expect(await res.json()).toEqual({ code: "no_recipe" })
  })

  it("un enlace vacío o demasiado largo", async () => {
    state.user = { id: "u-empty" }
    expect((await send({ url: "" })).status).toBe(400)
    expect((await send({ url: `https://x.example/${"a".repeat(3000)}` })).status).toBe(400)
    expect(state.fetch).not.toHaveBeenCalled()
  })
})
