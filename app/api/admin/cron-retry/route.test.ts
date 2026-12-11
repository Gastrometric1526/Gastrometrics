import { afterEach, describe, expect, it, vi } from "vitest"

// docs/391: /admin → Salud vuelve a correr solo los pasos que fallaron, sin repetir la corrida.
const hasAdminSession = vi.fn(async () => true)
vi.mock("@/lib/admin-auth", () => ({ hasAdminSession: () => hasAdminSession() }))

import { POST } from "./route"

const req = (body: unknown) => new Request("https://www.gastrometrics.org/api/admin/cron-retry", { method: "POST", body: JSON.stringify(body) })

describe("reintentar pasos de la tarea diaria", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); hasAdminSession.mockResolvedValue(true) })

  it("sin sesión de /admin, no", async () => {
    hasAdminSession.mockResolvedValue(false)
    expect((await POST(req({ steps: ["founderSeats"] }))).status).toBe(401)
  })

  it("llama a la tarea con CRON_SECRET y solo los pasos pedidos y conocidos", async () => {
    vi.stubEnv("CRON_SECRET", "secreto")
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, stillFailing: [] }), { status: 200 }))
    vi.stubGlobal("fetch", fetchMock)
    const res = await POST(req({ steps: ["founderSeats", "engagement", "noExiste"] }))
    expect(res.status).toBe(200)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("https://www.gastrometrics.org/api/cron/activation-emails?steps=founderSeats%2Cengagement")
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer secreto")
    expect(await res.json()).toMatchObject({ ok: true, stillFailing: [] })
  })

  it("sin pasos válidos no corre nada", async () => {
    vi.stubEnv("CRON_SECRET", "secreto")
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)
    expect((await POST(req({ steps: ["noExiste"] }))).status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
