import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const push = vi.fn(async (_message: unknown) => 1)
let user: { id: string; email: string } | null = null
let business: { name: string; owner_id: string } | null = null
let member: { user_id: string } | null = null

vi.mock("@/lib/services/admin-push", () => ({ sendAdminPush: (message: unknown) => push(message) }))
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServerClient: () => ({ auth: { getUser: async () => ({ data: { user } }) } }),
}))
vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdminClient: () => ({
    from: (table: string) => {
      const query = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => ({
          data: table === "businesses" ? business : table === "business_members" ? member : { full_name: "Ana" },
        }),
      }
      return query
    },
  }),
}))

import { POST } from "./route"
import { logActivity } from "@/lib/services/activity-log"

const call = (body: unknown) =>
  POST(new Request("http://localhost/api/notify/activity", { method: "POST", body: JSON.stringify(body) }))
let n = 0

describe("/api/notify/activity", () => {
  beforeEach(() => {
    push.mockClear()
    user = { id: `u${++n}`, email: "ana@correo.com" }
    business = { name: "La Terraza", owner_id: user.id }
    member = null
    delete process.env.FEEDBACK_NOTIFY_TO
  })

  afterEach(() => vi.unstubAllGlobals())

  it("rechaza acciones fuera de la lista y a quien no tiene sesión", async () => {
    expect((await call({ module: "recetas", action: "nudge_shown" })).status).toBe(400)
    user = null
    expect((await call({ module: "recetas", action: "created" })).status).toBe(401)
    expect(push).not.toHaveBeenCalled()
  })

  it("avisa con el nombre del negocio", async () => {
    await call({ module: "recetas", action: "created", businessId: "b1" })
    expect(push).toHaveBeenCalledWith({ title: "Receta creada", body: "Ana · ana@correo.com · La Terraza", url: `/admin?tab=cuentas&sub=lista&account=${user!.id}`, topic: "activity" })
  })

  it("sin negocio dice dashboard personal", async () => {
    await call({ module: "ingredientes", action: "imported", businessId: "main", count: 40 })
    expect(push).toHaveBeenCalledWith({
      title: "Ingredientes importados",
      body: "Ana · ana@correo.com · Dashboard personal · 40 elementos",
      url: `/admin?tab=cuentas&sub=lista&account=${user!.id}`,
      topic: "activity",
    })
  })

  it("forwards whitelisted origin codes to the real admin notification without changing authorization", async () => {
    expect((await call({ module: "ingredientes", action: "created", label: "Harina", source: "barcode_camera", businessId: "b1" })).status).toBe(200)
    expect(push).toHaveBeenLastCalledWith(expect.objectContaining({ title: "Ingrediente creado por escáner (cámara)", body: "Ana · ana@correo.com · Harina · La Terraza" }))
    expect((await call({ module: "ingredientes", action: "imported", source: "ticket", format: "foto", count: 0, updated: 2 })).status).toBe(200)
    expect(push).toHaveBeenLastCalledWith(expect.objectContaining({ title: "Precios de ingredientes actualizados: ticket · foto (OCR)", body: "Ana · ana@correo.com · Dashboard personal · 2 precios actualizados" }))
    expect((await call({ module: "ingredientes", action: "created", source: "constructor" })).status).toBe(200)
    expect(push).toHaveBeenLastCalledWith(expect.objectContaining({ title: "Ingrediente creado" }))
    business = { name: "Ajeno", owner_id: "otro" }
    expect((await call({ module: "ingredientes", action: "created", source: "barcode_photo", businessId: "b2" })).status).toBe(404)
    expect(push).toHaveBeenCalledTimes(3)
  })

  it("passes the confirmed creation and import metadata through the client log, HTTP route and push formatter", async () => {
    const requests: Promise<Response>[] = []
    const http = vi.fn((_url: string, init: RequestInit) => {
      const task = POST(new Request("http://localhost/api/notify/activity", init))
      requests.push(task)
      return task
    })
    vi.stubGlobal("fetch", http)
    logActivity({ user: user!, businessId: "b1", module: "ingredientes", action: "created", entityLabel: "Harina", metadata: { source: "barcode_photo", barcode: "PRIVATE", price: 99 } })
    await Promise.all(requests)
    expect(http).toHaveBeenCalledOnce()
    const payload=JSON.parse(http.mock.calls[0][1].body as string)
    expect(payload).toEqual({ module:"ingredientes", action:"created", businessId:"b1", label:"Harina", kind:null, source:"barcode_photo" })
    expect(push).toHaveBeenLastCalledWith(expect.objectContaining({ title: "Ingrediente creado por escáner (foto)" }))
    logActivity({ user: user!, businessId: null, module: "ingredientes", action: "imported", metadata: { source: "archivo", format: "csv", count: 4, updated: 1 } })
    await Promise.all(requests)
    expect(push).toHaveBeenLastCalledWith(expect.objectContaining({ title:"Ingredientes importados: CSV", body:"Ana · ana@correo.com · Dashboard personal · 4 ingredientes nuevos · 1 precio actualizado" }))
    logActivity({ user: user!, businessId: null, module: "recetas", action: "imported", metadata: { count: 1, newIngredients: 3, format: "pdf" } })
    await Promise.all(requests)
    expect(push).toHaveBeenLastCalledWith(expect.objectContaining({ title: "Receta importada: PDF", body: "Ana · ana@correo.com · Dashboard personal · 3 ingredientes nuevos al importar" }))
    expect(push).toHaveBeenCalledTimes(3)
  })

  it("no acepta un negocio ajeno, pero sí a quien es del equipo", async () => {
    business = { name: "Ajeno", owner_id: "otro" }
    expect((await call({ module: "menus", action: "created", businessId: "b2" })).status).toBe(404)
    expect(push).not.toHaveBeenCalled()
    member = { user_id: "x" }
    expect((await call({ module: "menus", action: "created", businessId: "b2" })).status).toBe(200)
    expect(push).toHaveBeenCalledTimes(1)
  })

  it("no avisa las acciones del dueño", async () => {
    process.env.FEEDBACK_NOTIFY_TO = "ana@correo.com"
    await call({ module: "recetas", action: "created" })
    expect(push).not.toHaveBeenCalled()
  })

  // docs/327 (pedido del dueño): entrar a la app o a un módulo nunca avisa; solo las acciones, con tope.
  it("entrar a un módulo no avisa, la app tampoco, y las acciones tienen tope", async () => {
    expect((await call({ module: "app", action: "opened" })).status).toBe(400)
    expect((await call({ module: "mep", action: "entered" })).status).toBe(400)
    expect(push).not.toHaveBeenCalled()
    for (let i = 0; i < 8; i++) await call({ module: "recetas", action: "created" })
    expect(push).toHaveBeenCalledTimes(5)
  })
})
