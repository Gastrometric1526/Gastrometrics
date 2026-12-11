import { describe, it, expect, vi, beforeEach } from "vitest"

// docs/384: la copia de la campaña a una cuenta nueva (entrar con Google) no se da por hecha
// sin sesión ni cuando el servidor responde con error: se reintenta en la siguiente carga.
const auth = { getSession: vi.fn(), updateUser: vi.fn() }
vi.mock("@/lib/supabase/client", () => ({ getSupabaseBrowserClient: () => ({ auth }) }))

const fresh = { source: "google", medium: "cpc", campaign: "costeo-dic26", content: null, term: null, landing: "/", at: new Date().toISOString() }
const session = (metadata: Record<string, unknown> = {}) => ({
  data: { session: { user: { created_at: new Date().toISOString(), user_metadata: metadata } } },
})

async function load() {
  vi.resetModules()
  return import("./acquisition-store")
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem("gm_acq", JSON.stringify(fresh))
  auth.getSession.mockReset()
  auth.updateUser.mockReset()
})

describe("syncAcquisitionToAccount", () => {
  it("sin sesión todavía: no se da por hecha y se copia cuando hay sesión", async () => {
    const store = await load()
    auth.getSession.mockResolvedValueOnce({ data: { session: null } })
    await store.syncAcquisitionToAccount()
    expect(auth.updateUser).not.toHaveBeenCalled()

    auth.getSession.mockResolvedValueOnce(session())
    auth.updateUser.mockResolvedValueOnce({ error: null })
    await store.syncAcquisitionToAccount()
    expect(auth.updateUser).toHaveBeenCalledTimes(1)
  })

  it("si el servidor responde con error, se reintenta", async () => {
    const store = await load()
    auth.getSession.mockResolvedValue(session())
    auth.updateUser.mockResolvedValueOnce({ error: { message: "network" } }).mockResolvedValueOnce({ error: null })
    await store.syncAcquisitionToAccount()
    await store.syncAcquisitionToAccount()
    expect(auth.updateUser).toHaveBeenCalledTimes(2)
  })

  it("copiada con éxito: no se vuelve a mandar", async () => {
    const store = await load()
    auth.getSession.mockResolvedValue(session())
    auth.updateUser.mockResolvedValue({ error: null })
    await store.syncAcquisitionToAccount()
    await store.syncAcquisitionToAccount()
    expect(auth.updateUser).toHaveBeenCalledTimes(1)
  })

  it("la cuenta ya tiene campaña: no se manda nada", async () => {
    const store = await load()
    auth.getSession.mockResolvedValue(session({ acquisition: fresh }))
    await store.syncAcquisitionToAccount()
    expect(auth.updateUser).not.toHaveBeenCalled()
  })
})
