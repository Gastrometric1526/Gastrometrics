import { describe, expect, it } from "vitest"
import { handleTeamData, type TeamDataAccess, type TeamDataStore, type TeamRow } from "@/lib/services/team-data"

/** Base en memoria: lo que la ruta ve con la service role. */
function memoryStore(seed: Record<string, TeamRow[]>): TeamDataStore & { tables: Record<string, TeamRow[]> } {
  const tables: Record<string, TeamRow[]> = JSON.parse(JSON.stringify(seed))
  const t = (name: string) => (tables[name] ??= [])
  return {
    tables,
    async select(table, businessId) {
      return t(table).filter((r) => (table === "businesses" ? r.id === businessId : r.business_id === businessId))
    },
    async byIds(table, ids) {
      return t(table).filter((r) => ids.includes(r.id))
    },
    async upsert(table, rows) {
      for (const row of rows) {
        const i = t(table).findIndex((r) => r.id === row.id)
        if (i >= 0) t(table)[i] = row
        else t(table).push(row)
      }
    },
    async insert(table, row) {
      if (t(table).some((r) => r.id === row.id)) return false
      t(table).push(row)
      return true
    },
    async updateIfRev(table, id, data, expectedRev) {
      const row = t(table).find((r) => r.id === id)
      if (!row || ((row.data.posRev as number | undefined) ?? null) !== expectedRev) return false
      row.data = data
      return true
    },
    async remove(table, ids) {
      tables[table] = t(table).filter((r) => !ids.includes(r.id))
    },
  }
}

const access = (over: Partial<{ member: boolean; costs: boolean; features: string[] }> = {}): TeamDataAccess => ({
  isMember: async (b) => b === "b1" && (over.member ?? true),
  seesCosts: async () => over.costs ?? false,
  hasFeature: async (_b, f) => (over.features ?? ["recipes", "ingredients", "manual_sales"]).includes(f),
})

const recipeRow = (id: string, business = "b1"): TeamRow => ({
  id,
  business_id: business,
  owner_id: "owner",
  name: "Hamburguesa",
  classification: "Plato fuerte",
  is_sub_recipe: false,
  data: { yieldAmount: 1, costPerServing: 70, totalCost: 70, unitPrice: 200, procedure: ["Armar"], ingredients: [{ id: "l1", quantity: 0.2, cost: 70 }] },
})

const seed = () => ({
  recipes: [recipeRow("burger"), recipeRow("ajena", "b2")],
  ingredients: [{ id: "carne", business_id: "b1", owner_id: "owner", name: "Carne", category: "RES", data: { unit: "kg", supplier: "A", pricing: { purchasePrice: 350, pricePerUnit: 350 } } }],
  sales_imports: [] as TeamRow[],
  menus: [] as TeamRow[],
})
const noMenus = async () => []

describe("/api/team/data (docs/381)", () => {
  it("lee las recetas del negocio sin costos (y nada de otro negocio)", async () => {
    const store = memoryStore(seed())
    const res = await handleTeamData({ op: "read", table: "recipes", businessId: "b1" }, "cook", access(), store, noMenus)
    expect(res.status).toBe(200)
    const rows = res.body.rows as TeamRow[]
    expect(rows.map((r) => r.id)).toEqual(["burger"])
    expect(rows[0].data.costPerServing).toBe(0)
    expect(rows[0].data.totalCost).toBe(0)
    expect((rows[0].data.ingredients as { cost: number }[])[0].cost).toBe(0)
    expect(rows[0].data.unitPrice).toBe(200)
    expect(JSON.stringify(rows)).not.toContain("350")
  })

  it("no deja leer a quien no es del negocio, ni sirve a quien sí ve costos (lee directo)", async () => {
    const store = memoryStore(seed())
    expect((await handleTeamData({ op: "read", table: "recipes", businessId: "b2" }, "cook", access(), store, noMenus)).status).toBe(403)
    expect((await handleTeamData({ op: "read", table: "recipes", businessId: "b1" }, "x", access({ costs: true }), store, noMenus)).status).toBe(409)
    expect((await handleTeamData({ op: "read", table: "team_members" as never, businessId: "b1" }, "x", access(), store, noMenus)).status).toBe(400)
  })

  it("guardar una receta con datos recortados conserva costos, ingredientes y precio", async () => {
    const store = memoryStore(seed())
    const sent: TeamRow = { ...recipeRow("burger"), name: "Hamburguesa doble", owner_id: "cook", data: { yieldAmount: 1, costPerServing: 0, totalCost: 0, unitPrice: 0, procedure: ["Armar", "Servir"], ingredients: [{ id: "l1", quantity: 0.2, cost: 0 }] } }
    const res = await handleTeamData({ op: "upsert", table: "recipes", businessId: "b1", rows: [sent] }, "cook", access(), store, noMenus)
    expect(res.status).toBe(200)
    const saved = store.tables.recipes.find((r) => r.id === "burger")!
    expect(saved.name).toBe("Hamburguesa doble")
    expect(saved.owner_id).toBe("owner")
    expect(saved.data).toMatchObject({ yieldAmount: 1, costPerServing: 70, totalCost: 70, unitPrice: 200, procedure: ["Armar", "Servir"] })
    expect(saved.data.ingredients).toEqual([{ id: "l1", quantity: 0.2, cost: 70 }])
  })

  it("no crea recetas, no toca otro negocio y exige el módulo", async () => {
    const store = memoryStore(seed())
    const fresh = { ...recipeRow("nueva"), data: {} }
    expect((await handleTeamData({ op: "upsert", table: "recipes", businessId: "b1", rows: [fresh] }, "cook", access(), store, noMenus)).body.error).toBe("costs_required")
    const other = { ...recipeRow("ajena"), business_id: "b1" }
    expect((await handleTeamData({ op: "upsert", table: "recipes", businessId: "b1", rows: [other] }, "cook", access(), store, noMenus)).status).toBe(403)
    expect((await handleTeamData({ op: "delete", table: "recipes", businessId: "b1", ids: ["burger"] }, "cook", access(), store, noMenus)).body.error).toBe("costs_required")
    expect((await handleTeamData({ op: "delete", table: "ingredients", businessId: "b1", ids: ["ajena"] }, "cook", access(), store, noMenus)).status).toBe(200)
    expect((await handleTeamData({ op: "upsert", table: "recipes", businessId: "b1", rows: [recipeRow("burger")] }, "cook", access({ features: ["pos"] }), store, noMenus)).status).toBe(403)
    expect((await handleTeamData({ op: "upsert", table: "inventory_items", businessId: "b1", rows: [] }, "cook", access(), store, noMenus)).status).toBe(403)
    expect(store.tables.recipes.find((r) => r.id === "ajena")!.business_id).toBe("b2")
  })

  it("ingrediente: cambia el proveedor, el precio se queda", async () => {
    const store = memoryStore(seed())
    const sent: TeamRow = { id: "carne", business_id: "b1", name: "Carne molida", category: "RES", data: { unit: "kg", supplier: "B", pricing: { purchasePrice: 0, pricePerUnit: 0 } } }
    await handleTeamData({ op: "upsert", table: "ingredients", businessId: "b1", rows: [sent] }, "cook", access(), store, noMenus)
    const saved = store.tables.ingredients[0]
    expect(saved.name).toBe("Carne molida")
    expect(saved.data).toEqual({ unit: "kg", supplier: "B", pricing: { purchasePrice: 350, pricePerUnit: 350 } })
  })

  it("venta del mesero: el servidor pone el costo (insert, luego update con versión)", async () => {
    const store = memoryStore(seed())
    const line = (id: string, quantity: number) => ({ id, rawDishName: "Hamburguesa", recipeId: "burger", quantity, unitPrice: 200, revenue: 200 * quantity, theoreticalCost: 0 })
    const day = (lines: unknown[], posRev: number) => ({ id: "dia", business_id: "b1", data: { lines, posRev, totalRevenue: 0, totalTheoreticalCost: 0 } })
    const ins = await handleTeamData({ op: "insert", table: "sales_imports", businessId: "b1", row: day([line("a", 2)], 1) }, "waiter", access(), store, noMenus)
    expect(ins.body).toEqual({ ok: true })
    expect(store.tables.sales_imports[0].data.totalTheoreticalCost).toBe(140)
    // Segundo cobro: el mesero manda todo el día con costos en 0 (los leyó recortados).
    const again = await handleTeamData({ op: "insert", table: "sales_imports", businessId: "b1", row: day([line("a", 2)], 1) }, "waiter", access(), store, noMenus)
    expect(again.body).toEqual({ conflict: true })
    const stale = await handleTeamData({ op: "update_if_rev", table: "sales_imports", businessId: "b1", row: day([line("a", 2), line("b", 1)], 2), expectedRev: 0 }, "waiter", access(), store, noMenus)
    expect(stale.body).toEqual({ applied: false })
    const upd = await handleTeamData({ op: "update_if_rev", table: "sales_imports", businessId: "b1", row: day([line("a", 2), line("b", 1)], 2), expectedRev: 1 }, "waiter", access(), store, noMenus)
    expect(upd.body).toEqual({ applied: true })
    const lines = store.tables.sales_imports[0].data.lines as { theoreticalCost: number }[]
    expect(lines.map((l) => l.theoreticalCost)).toEqual([140, 70])
    expect(store.tables.sales_imports[0].data.totalTheoreticalCost).toBe(210)
  })
})

/**
 * Matriz de permisos (docs/381, revisión externa). Una prueba por fila. La misma matriz corre
 * contra la base de verdad en e2e/local/05-costos-del-equipo.spec.ts.
 */
describe("matriz de permisos de costos (docs/381)", () => {
  const full = () => ({
    ...seed(),
    inventory_items: [{ id: "carne", business_id: "b1", owner_id: "owner", name: "Carne", data: { currentStock: 4, unit: "kg", price: 350, weightedAverageCost: 340, totalValue: 1400 } }],
    businesses: [{ id: "b1", business_id: null, owner_id: "owner", name: "Bistró", data: { expenses: { rent: 20000 }, targetFoodCostPercent: 30, color: "naranja" } }],
  })
  const cook = access({ features: ["recipes", "ingredients", "pos", "parts_v1"] })
  const costValues = ["350", "340", "1400", "20000", "\"costPerServing\":70", "\"totalCost\":70"]

  it("cocinero sin costos: no recibe ningún costo real (recetas, ingredientes, inventario, negocio)", async () => {
    const store = memoryStore(full())
    for (const table of ["recipes", "ingredients", "inventory_items", "businesses"] as const) {
      const res = await handleTeamData({ op: "read", table, businessId: "b1" }, "cook", cook, store, noMenus)
      expect(res.status, table).toBe(200)
      const json = JSON.stringify(res.body.rows)
      for (const v of costValues) expect(json, `${table} ${v}`).not.toContain(v)
    }
    const recipe = ((await handleTeamData({ op: "read", table: "recipes", businessId: "b1" }, "cook", cook, store, noMenus)).body.rows as TeamRow[])[0]
    expect(recipe.data.unitPrice).toBe(200) // el precio de venta sí se ve
  })

  it("cocinero cambia las instrucciones: los costos de la base quedan iguales", async () => {
    const store = memoryStore(full())
    const [read] = (await handleTeamData({ op: "read", table: "recipes", businessId: "b1" }, "cook", cook, store, noMenus)).body.rows as TeamRow[]
    const res = await handleTeamData({ op: "upsert", table: "recipes", businessId: "b1", rows: [{ ...read, data: { ...read.data, procedure: ["Armar", "Emplatar"] } }] }, "cook", cook, store, noMenus)
    expect(res.status).toBe(200)
    expect(store.tables.recipes.find((r) => r.id === "burger")!.data).toEqual({ ...recipeRow("burger").data, procedure: ["Armar", "Emplatar"] })
    // Ingrediente: cambia el nombre, el precio sigue.
    const [ing] = (await handleTeamData({ op: "read", table: "ingredients", businessId: "b1" }, "cook", cook, store, noMenus)).body.rows as TeamRow[]
    await handleTeamData({ op: "upsert", table: "ingredients", businessId: "b1", rows: [{ ...ing, name: "Carne de res" }] }, "cook", cook, store, noMenus)
    expect(store.tables.ingredients[0]).toMatchObject({ name: "Carne de res", data: { pricing: { purchasePrice: 350, pricePerUnit: 350 } } })
  })

  it("cocinero intenta cambiar ingredientes o cantidades: el servidor lo rechaza y nada cambia", async () => {
    const store = memoryStore(full())
    const [read] = (await handleTeamData({ op: "read", table: "recipes", businessId: "b1" }, "cook", cook, store, noMenus)).body.rows as TeamRow[]
    for (const ingredients of [[{ id: "l1", quantity: 0.5, cost: 0 }], [], [{ id: "l1", quantity: 0.2, cost: 0 }, { id: "l2", ingredientId: "carne", quantity: 1, cost: 0 }]]) {
      const res = await handleTeamData({ op: "upsert", table: "recipes", businessId: "b1", rows: [{ ...read, data: { ...read.data, ingredients } }] }, "cook", cook, store, noMenus)
      expect(res).toEqual({ status: 403, body: { error: "costs_required" } })
    }
    const [ing] = (await handleTeamData({ op: "read", table: "ingredients", businessId: "b1" }, "cook", cook, store, noMenus)).body.rows as TeamRow[]
    const price = await handleTeamData({ op: "upsert", table: "ingredients", businessId: "b1", rows: [{ ...ing, data: { ...ing.data, pricing: { purchasePrice: 1 } } }] }, "cook", cook, store, noMenus)
    expect(price.status).toBe(403)
    expect(store.tables).toMatchObject({ recipes: full().recipes, ingredients: full().ingredients })
  })

  it("mesero anota una venta: se guarda y el costo lo pone el servidor", async () => {
    const store = memoryStore(full())
    const waiter = access({ features: ["pos", "manual_sales", "parts_v1", "pos.charge"] })
    const row = { id: "dia", business_id: "b1", data: { lines: [{ id: "a", rawDishName: "Hamburguesa", recipeId: "burger", quantity: 3, unitPrice: 200, revenue: 600, theoreticalCost: 0 }], totalRevenue: 600, totalTheoreticalCost: 0 } }
    expect((await handleTeamData({ op: "upsert", table: "sales_imports", businessId: "b1", rows: [row] }, "waiter", waiter, store, noMenus)).status).toBe(200)
    expect(store.tables.sales_imports[0].data).toMatchObject({ totalRevenue: 600, totalTheoreticalCost: 210 })
    // Lo que el mesero relee va sin costo.
    const back = (await handleTeamData({ op: "read", table: "sales_imports", businessId: "b1" }, "waiter", waiter, store, noMenus)).body.rows as TeamRow[]
    expect(back[0].data.totalTheoreticalCost).toBe(0)
  })

  it("invitado con «Ver costos»: lee todo directo (el servidor recortado no le aplica)", async () => {
    const { memberSeesCosts } = await import("@/lib/team-costs")
    expect(memberSeesCosts(["recipes", "parts_v1", "info.costs"])).toBe(true)
    const res = await handleTeamData({ op: "read", table: "recipes", businessId: "b1" }, "chef", access({ costs: true }), memoryStore(full()), noMenus)
    expect(res).toEqual({ status: 409, body: { error: "sees_costs" } })
  })

  it("dueño: lo ve todo (no es invitado; la ruta no es para él y su lectura es directa)", async () => {
    const { memberSeesCosts } = await import("@/lib/team-costs")
    // Sin partes (como el dueño o un invitado de antes): ve costos.
    expect(memberSeesCosts(null)).toBe(true)
    expect(memberSeesCosts([])).toBe(true)
    const res = await handleTeamData({ op: "read", table: "recipes", businessId: "b1" }, "owner", access({ member: false }), memoryStore(full()), noMenus)
    expect(res.status).toBe(403)
  })

  it("sin Inventario: el inventario llega sin costos y no se puede escribir", async () => {
    const { memberSeesCosts } = await import("@/lib/team-costs")
    expect(memberSeesCosts(["recipes", "parts_v1"])).toBe(false)
    for (const mod of ["inventory", "purchase_orders_manual", "purchase_orders_auto", "stats_panorama", "stats_finance", "merma"]) expect(memberSeesCosts(["parts_v1", mod]), mod).toBe(true)
    const store = memoryStore(full())
    const read = await handleTeamData({ op: "read", table: "inventory_items", businessId: "b1" }, "cook", cook, store, noMenus)
    expect((read.body.rows as TeamRow[])[0].data).toMatchObject({ currentStock: 4, price: 0, weightedAverageCost: 0, totalValue: 0 })
    for (const table of ["inventory_items", "inventory_snapshots", "purchase_orders"] as const) {
      expect((await handleTeamData({ op: "upsert", table, businessId: "b1", rows: [] }, "cook", cook, store, noMenus)).status, table).toBe(403)
    }
    expect(store.tables.inventory_items[0].data.price).toBe(350)
  })
})
