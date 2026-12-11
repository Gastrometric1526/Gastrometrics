import { beforeEach, describe, expect, it, vi } from "vitest"

/** Reseñas a nombre de otra cuenta (docs/387). Sin red: la base y la sesión simuladas. */
const state = vi.hoisted(() => ({ user: null as null | { email: string }, rows: [] as any[] }))

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServerClient: () => ({ auth: { getUser: async () => ({ data: { user: state.user } }) } }),
}))
vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdminClient: () => ({ from: () => ({ insert: async (row: any) => (state.rows.push(row), { error: null }) }) }),
}))
vi.mock("@/lib/services/notify-feedback", () => ({ isFeedbackNotifyConfigured: () => false, sendFeedbackNotification: vi.fn() }))

import { POST } from "./route"

const send = (body: Record<string, unknown>) =>
  POST(new Request("http://localhost/api/feedback/submit", { method: "POST", headers: { "x-forwarded-for": `10.0.0.${Math.floor(Math.random() * 250)}` }, body: JSON.stringify(body) }))

beforeEach(() => {
  state.user = null
  state.rows = []
})

describe("opiniones y reseñas (docs/387)", () => {
  it("con sesión, el correo guardado es el de la cuenta, no el que viene en el formulario", async () => {
    state.user = { email: "real@cuenta.test" }
    await send({ type: "experiencia", message: "[9/10] [publicable] Muy buena", userEmail: "otra@persona.test" })
    expect(state.rows[0].user_email).toBe("real@cuenta.test")
  })
  it("sin sesión, una reseña no queda como publicable (no se puede comprobar de quién es)", async () => {
    await send({ type: "experiencia", message: "[9/10] [publicable] Muy buena", userEmail: "otra@persona.test" })
    expect(state.rows[0].message).not.toContain("[publicable]")
  })
  it("el formulario de contacto sin sesión guarda el correo que escribió la persona", async () => {
    await send({ type: "sugerencia", message: "Hola", userEmail: "visita@correo.test" })
    expect(state.rows[0].user_email).toBe("visita@correo.test")
  })
})
