import { beforeEach, describe, expect, it, vi } from "vitest"
import { GET } from "./route"
const m = vi.hoisted(() => ({ allowed: true, listUsers: vi.fn(), from: vi.fn() }))
vi.mock("@/lib/admin-auth", () => ({ hasAdminSession: async () => m.allowed }))
vi.mock("@/lib/supabase/admin", () => ({ getSupabaseAdminClient: () => ({ auth: { admin: { listUsers: m.listUsers } }, from: m.from }) }))
const rows = [{ event_name:"welcome:shown",business_id:"pending",created_at:"2026-12-29T10:00:00Z" }, { event_name:"welcome:skipped:1",business_id:"deleted",created_at:"2026-12-29T10:00:00Z" }]
beforeEach(() => {
  m.allowed = true; m.listUsers.mockReset(); m.from.mockReset()
  m.listUsers.mockResolvedValue({ data: { users: [
    {id:"done",email:"done@example.invalid",email_confirmed_at:"x",user_metadata:{ gm_onboarding:{status:"done",at:"x"}, privateDocument:"do-not-expose" }},
    {id:"pending",email:"pending@example.invalid",email_confirmed_at:"x",user_metadata:{}},
    {id:"unknown",email:"unknown@example.invalid",user_metadata:{}},
  ] }, error: null })
  const query = { select: () => query, like: () => query, order: () => query, in: () => query, not: () => query, range: async () => ({ data: rows, error: null }) }
  const empty = { ...query, select: () => empty, like: () => empty, order: () => empty, in: () => empty, not: () => empty, range: async () => ({ data: [], error: null }) }
  m.from.mockImplementation((table:string) => table === "product_events" ? query : empty)
})
describe("GET /api/admin/welcome", () => {
  it("prohíbe ver la bienvenida por cuenta sin sesión admin", async () => {
    m.allowed = false
    expect((await GET()).status).toBe(401)
    expect(m.listUsers).not.toHaveBeenCalled(); expect(m.from).not.toHaveBeenCalled()
  })
  it("solo devuelve identidad mínima y el estado derivado de cuentas existentes", async () => {
    const response = await GET()
    expect(response.status).toBe(200)
    expect(response.headers.get("Cache-Control")).toBe("private, no-store")
    const body = await response.json()
    expect(JSON.stringify(body)).not.toContain("do-not-expose")
    expect(body.accounts).toEqual([
      {userId:"done",email:"done@example.invalid",confirmed:true,status:"done"},
      {userId:"pending",email:"pending@example.invalid",confirmed:true,status:"pending"},
      {userId:"unknown",email:"unknown@example.invalid",confirmed:false,status:"unrecorded"},
    ])
  })
  it("no transforma un fallo de Auth en resultados falsos", async () => {
    m.listUsers.mockResolvedValue({data:{users:[]},error:new Error("offline")})
    expect((await GET()).status).toBe(500)
  })
})
