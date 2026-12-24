/**
 * Costos protegidos en el servidor (docs/381), contra la base local de verdad (migración 0044).
 *
 * El dueño (cuenta e2e) arma un negocio con un ingrediente, una receta y una venta. La segunda
 * cuenta (e2e-equipo) entra como invitada:
 * Matriz de permisos (una prueba por fila, como lib/services/team-data.test.ts):
 * - sin «Ver costos»: la base no le da la fila (ni leer ni escribir directo); por el servicio de
 *   /api/team/data recibe los datos con costos en 0, y al guardar los costos se conservan;
 * - con «Ver costos», con un módulo que los necesita o siendo de antes de las partes: lee todo;
 * - el dueño siempre lee todo.
 * No usa el navegador: prueba la base y el servicio (lib/services/team-data.ts) con las mismas
 * funciones de la base que usa la ruta. Al final borra lo que creó.
 */

import { test, expect } from "@playwright/test"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import { isLocal, localEnv, quietOverlays } from "./fixtures"
import { handleTeamData, type TeamRow } from "../../lib/services/team-data"

test.describe.configure({ mode: "serial" })
test.skip(!isLocal(), "Solo contra el Supabase local de Docker.")

const env = localEnv()
const BIZ = "e2e-costos-equipo"
const TEAM_ROW = "e2e-costos-equipo-tm"
const admin = () => createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })

async function signIn(email: string, password: string): Promise<SupabaseClient> {
  const client = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

async function setFeatures(features: string[]) {
  const { error } = await admin().from("team_members").update({ allowed_features: features }).eq("id", TEAM_ROW)
  if (error) throw error
}

/** El servicio de /api/team/data con la sesión de la invitada y la base sin políticas. */
function teamData(member: SupabaseClient, userId: string) {
  const db = admin()
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await member.rpc(fn, args)
    if (error) throw error
    return data === true
  }
  return (req: Parameters<typeof handleTeamData>[0]) =>
    handleTeamData(
      req,
      userId,
      {
        isMember: (b) => rpc("is_business_member", { target_business_id: b }),
        seesCosts: (b) => rpc("member_sees_costs", { target_business_id: b }),
        hasFeature: (b, f) => rpc("has_feature_access", { target_business_id: b, feature_key: f }),
      },
      {
        select: async (table, b) => ((await db.from(table).select("*").eq(table === "businesses" ? "id" : "business_id", b)).data ?? []) as TeamRow[],
        byIds: async (table, ids) => ((await db.from(table).select("*").in("id", ids)).data ?? []) as TeamRow[],
        upsert: async (table, rows) => {
          const { error } = await db.from(table).upsert(rows)
          if (error) throw error
        },
        insert: async (table, row) => !(await db.from(table).insert(row)).error,
        updateIfRev: async () => false,
        remove: async (table, ids) => {
          await db.from(table).delete().in("id", ids)
        },
      },
      async () => [],
    )
}

test.beforeAll(async () => {
  const db = admin()
  const owner = env.E2E_OWNER_ID
  await db.from("businesses").delete().eq("id", BIZ)
  await db.from("team_members").delete().eq("id", TEAM_ROW)
  const must = (r: { error: unknown }) => {
    if (r.error) throw r.error
  }
  must(await db.from("businesses").insert({ id: BIZ, owner_id: owner, name: "Costos del equipo", data: { expenses: { rent: 20000 }, targetFoodCostPercent: 30 } }))
  must(
    await db.from("ingredients").insert({
      id: `${BIZ}-carne`,
      business_id: BIZ,
      owner_id: owner,
      name: "Carne",
      category: "RES",
      data: { unit: "kg", supplier: "Mercado", pricing: { purchasePrice: 350, netContent: 1, pricePerUnit: 350, lastUpdated: "x" } },
    }),
  )
  must(
    await db.from("recipes").insert({
      id: `${BIZ}-burger`,
      business_id: BIZ,
      owner_id: owner,
      name: "Hamburguesa",
      classification: "Plato fuerte",
      is_sub_recipe: false,
      data: { yieldAmount: 1, totalCost: 70, costPerServing: 70, unitPrice: 200, procedure: ["Armar"], ingredients: [{ id: "l1", ingredientId: `${BIZ}-carne`, quantity: 0.2, cost: 70, unitCost: 350 }] },
    }),
  )
  must(await db.from("inventory_items").insert({ id: `${BIZ}-carne`, business_id: BIZ, owner_id: owner, data: { name: "Carne", unit: "kg", currentStock: 4, minStock: 1, price: 350 } }))
  const log = { business_id: BIZ, user_id: owner, user_name: "Dueño", module: "recetas", entity_label: "Hamburguesa", is_notification: true }
  must(await db.from("activity_log").insert({ ...log, action: "price_raised", metadata: { from: 190, to: 200 } }))
  must(await db.from("activity_log").insert({ ...log, action: "margin_up", metadata: { price: 200, from: 62.5, to: 65 } }))
  must(
    await db.from("team_members").insert({
      id: TEAM_ROW,
      owner_id: owner,
      email: env.E2E_SECOND_EMAIL,
      name: "Persona de Equipo",
      status: "activo",
      scope: BIZ,
      allowed_features: ["recipes", "ingredients", "pos", "manual_sales", "parts_v1", "pos.orders", "pos.charge"],
      invited_user_id: env.E2E_SECOND_ID,
    }),
  )
  must(await db.from("business_members").upsert({ business_id: BIZ, user_id: env.E2E_SECOND_ID, role: "member" }))
})

test.afterAll(async () => {
  const db = admin()
  for (const t of ["sales_imports", "recipes", "ingredients", "inventory_items", "activity_log", "pos_data"]) await db.from(t).delete().eq("business_id", BIZ)
  await db.from("business_members").delete().eq("business_id", BIZ)
  await db.from("team_members").delete().eq("id", TEAM_ROW)
  await db.from("businesses").delete().eq("id", BIZ)
})

// ---- Matriz de permisos (docs/381): una prueba por fila, igual que lib/services/team-data.test.ts.

const COOK = ["recipes", "ingredients", "pos", "manual_sales", "parts_v1", "pos.orders", "pos.charge"]
const recipeData = async () => (await admin().from("recipes").select("name, data").eq("id", `${BIZ}-burger`).single()).data as { name: string; data: Record<string, unknown> }
const ingredientData = async () => (await admin().from("ingredients").select("name, data").eq("id", `${BIZ}-carne`).single()).data as { name: string; data: { pricing: { purchasePrice: number } } }

async function asCook() {
  await setFeatures(COOK)
  const member = await signIn(env.E2E_SECOND_EMAIL, env.E2E_SECOND_PASSWORD)
  return { member, call: teamData(member, env.E2E_SECOND_ID) }
}

test("fila 1 · cocinero sin costos: no recibe costos reales (ni directo ni por el servidor)", async () => {
  const { member, call } = await asCook()
  expect((await member.rpc("is_business_member", { target_business_id: BIZ })).data).toBe(true)
  expect((await member.rpc("member_sees_costs", { target_business_id: BIZ })).data).toBe(false)
  for (const table of ["recipes", "ingredients", "inventory_items", "sales_imports", "purchase_orders", "inventory_snapshots"]) {
    const { data } = await member.from(table).select("*").eq("business_id", BIZ)
    expect(data ?? [], `${table} directo`).toEqual([])
  }
  expect((await member.from("businesses").select("*").eq("id", BIZ)).data ?? []).toEqual([])
  // El historial no le muestra «margen sube» (lleva márgenes); sí lo demás.
  const log = (await member.from("activity_log").select("action").eq("business_id", BIZ)).data ?? []
  expect(log.map((r) => r.action)).toEqual(["price_raised"])

  const [recipe] = (await call({ op: "read", table: "recipes", businessId: BIZ })).body.rows as TeamRow[]
  expect(recipe.data).toMatchObject({ costPerServing: 0, totalCost: 0, unitPrice: 200, procedure: ["Armar"] })
  for (const table of ["ingredients", "inventory_items"] as const) {
    expect(JSON.stringify((await call({ op: "read", table, businessId: BIZ })).body.rows), table).not.toContain("350")
  }
  const business = (await call({ op: "read", table: "businesses", businessId: BIZ })).body.rows as TeamRow[]
  expect(business[0].data).toMatchObject({ expenses: { rent: 0 }, targetFoodCostPercent: 0 })
})

test("fila 2 · cocinero cambia las instrucciones: los costos de la base quedan iguales", async () => {
  const { call } = await asCook()
  const [recipe] = (await call({ op: "read", table: "recipes", businessId: BIZ })).body.rows as TeamRow[]
  const saved = await call({ op: "upsert", table: "recipes", businessId: BIZ, rows: [{ ...recipe, data: { ...recipe.data, procedure: ["Armar", "Servir"] } }] })
  expect(saved.status).toBe(200)
  expect((await recipeData()).data).toMatchObject({ costPerServing: 70, totalCost: 70, unitPrice: 200, procedure: ["Armar", "Servir"] })
  const [ing] = (await call({ op: "read", table: "ingredients", businessId: BIZ })).body.rows as TeamRow[]
  expect((await call({ op: "upsert", table: "ingredients", businessId: BIZ, rows: [{ ...ing, name: "Carne de res" }] })).status).toBe(200)
  expect(await ingredientData()).toMatchObject({ name: "Carne de res", data: { pricing: { purchasePrice: 350 } } })
})

test("fila 3 · cocinero intenta cambiar ingredientes o cantidades: rechazado (servidor y base)", async () => {
  const { member, call } = await asCook()
  const before = await recipeData()
  const [recipe] = (await call({ op: "read", table: "recipes", businessId: BIZ })).body.rows as TeamRow[]
  const lines = recipe.data.ingredients as Record<string, unknown>[]
  const tries = await call({ op: "upsert", table: "recipes", businessId: BIZ, rows: [{ ...recipe, data: { ...recipe.data, ingredients: [{ ...lines[0], quantity: 1 }] } }] })
  expect(tries).toEqual({ status: 403, body: { error: "costs_required" } })
  // Directo a la base: la política lo rechaza (update sin efecto, insert con error).
  await member.from("recipes").update({ name: "Cambiada", data: { ...before.data, totalCost: 0 } }).eq("id", `${BIZ}-burger`)
  const inserted = await member.from("recipes").insert({ id: `${BIZ}-intento`, business_id: BIZ, owner_id: env.E2E_SECOND_ID, name: "Intento", data: {} })
  expect(inserted.error).not.toBeNull()
  await member.from("ingredients").update({ data: { pricing: { purchasePrice: 0 } } }).eq("id", `${BIZ}-carne`)
  expect(await recipeData()).toEqual(before)
  expect((await ingredientData()).data.pricing.purchasePrice).toBe(350)
})

test("fila 4 · mesero anota una venta: se guarda y el costo lo pone el servidor", async () => {
  const { call } = await asCook()
  const sale = await call({
    op: "upsert",
    table: "sales_imports",
    businessId: BIZ,
    rows: [{ id: `${BIZ}-venta`, business_id: BIZ, data: { lines: [{ id: "a", rawDishName: "Hamburguesa", recipeId: `${BIZ}-burger`, quantity: 2, unitPrice: 200, revenue: 400, theoreticalCost: 0 }], totalRevenue: 400, totalTheoreticalCost: 0 } }],
  })
  expect(sale.status).toBe(200)
  const saved = (await admin().from("sales_imports").select("data").eq("id", `${BIZ}-venta`).single()).data?.data as { totalRevenue: number; totalTheoreticalCost: number }
  expect(saved).toMatchObject({ totalRevenue: 400, totalTheoreticalCost: 140 })
})

test("fila 5 · invitado con «Ver costos» (o un módulo que los da, o de antes de las partes): ve todo", async () => {
  for (const features of [
    ["recipes", "parts_v1", "info.costs"],
    ["recipes", "inventory", "parts_v1"],
    ["recipes", "merma", "parts_v1"],
    ["recipes", "pos"],
  ]) {
    await setFeatures(features)
    const member = await signIn(env.E2E_SECOND_EMAIL, env.E2E_SECOND_PASSWORD)
    expect((await member.rpc("member_sees_costs", { target_business_id: BIZ })).data, features.join(",")).toBe(true)
    const { data } = await member.from("recipes").select("data").eq("business_id", BIZ)
    expect((data?.[0]?.data as { costPerServing?: number })?.costPerServing, features.join(",")).toBe(70)
    expect((await teamData(member, env.E2E_SECOND_ID)({ op: "read", table: "recipes", businessId: BIZ })).status).toBe(409)
  }
})

test("fila 6 · el dueño ve todo", async () => {
  const owner = await signIn(env.E2E_EMAIL, env.E2E_PASSWORD)
  expect((await owner.rpc("member_sees_costs", { target_business_id: BIZ })).data).toBe(true)
  expect(((await owner.from("ingredients").select("data").eq("business_id", BIZ)).data?.[0]?.data as { pricing: { purchasePrice: number } }).pricing.purchasePrice).toBe(350)
  expect(((await owner.from("inventory_items").select("data").eq("business_id", BIZ)).data?.[0]?.data as { price: number }).price).toBe(350)
  expect(((await owner.from("activity_log").select("action").eq("business_id", BIZ)).data ?? []).map((r) => r.action).sort()).toEqual(["margin_up", "price_raised"])
})

test("fila 7 · sin Inventario: no hay costos por el inventario", async () => {
  const { member, call } = await asCook()
  expect((await member.from("inventory_items").select("*").eq("business_id", BIZ)).data ?? []).toEqual([])
  const rows = (await call({ op: "read", table: "inventory_items", businessId: BIZ })).body.rows as TeamRow[]
  expect(rows[0].data).toMatchObject({ currentStock: 4, price: 0 })
  expect((await call({ op: "upsert", table: "inventory_items", businessId: BIZ, rows })).status).toBe(403)
  expect((await admin().from("inventory_items").select("data").eq("id", `${BIZ}-carne`).single()).data?.data).toMatchObject({ price: 350 })
})

test("fila 8 · horario del personal (docs/386): sin costos ni «Horario» no se lee ni se cambia; con «Horario», sí", async () => {
  const staffId = `${BIZ}::staff`
  const schedule = { staff: [{ id: "p1", name: "Ana", rate: 80 }], shifts: [] }
  const { error } = await admin().from("pos_data").upsert({ id: staffId, business_id: BIZ, owner_id: env.E2E_OWNER_ID, kind: "config", data: schedule })
  if (error) throw error
  const { member } = await asCook()
  expect((await member.from("pos_data").select("id").eq("id", staffId)).data ?? []).toEqual([])
  await member.from("pos_data").update({ data: { staff: [], shifts: [] } }).eq("id", staffId)
  expect((await admin().from("pos_data").select("data").eq("id", staffId).single()).data?.data).toMatchObject({ staff: [{ rate: 80 }] })
  await setFeatures([...COOK, "pos.schedule"])
  try {
    const seen = (await member.from("pos_data").select("data").eq("id", staffId)).data ?? []
    expect(seen).toHaveLength(1)
  } finally {
    await setFeatures(COOK)
  }
})


test("Dueño: el dashboard muestra PDF generado por el equipo sin revelar el cliente", async ({ page, context }) => {
  const { member } = await asCook()
  // Registro sintético del mismo tipo que recordPdfExport, con sesión real de invitado.
  const { error } = await member.from("activity_log").insert({ business_id: BIZ, user_id: env.E2E_SECOND_ID, user_name: "Persona de Equipo", module: "pdf", action: "exported", entity_label: "invoice", metadata: { name: "Cliente privado sintético" }, is_notification: false })
  if (error) throw error
  await quietOverlays(context, env.E2E_OWNER_ID)
  await page.goto("/dashboard", { waitUntil: "networkidle" })
  await page.getByRole("button", { name: "Actividad del equipo", exact: true }).click()
  const feed = page.getByTestId("team-activity-feed")
  await expect(feed).toContainText("Persona de Equipo")
  await expect(feed).toContainText("PDF generado/exportado")
  await feed.getByLabel("Filtrar por negocio").selectOption(BIZ)
  await expect(feed).toContainText("Costos del equipo")
  await expect(feed).not.toContainText("Cliente privado sintético")
  const response = await page.request.get(`/api/team/activity?business=${BIZ}`)
  expect(response.ok()).toBe(true)
  const body = await response.text()
  expect(body).toContain("invoice")
  expect(body).not.toContain("Cliente privado sintético")
})

test("historial sin costos: conserva importes de venta, no costos; Panorama implica costos según la política existente", async () => {
  const db = admin()
  const saleId = `${BIZ}-history-only`
  const date = new Date().toISOString()
  const payload = {
    fileName: "Historial sintético", importedAt:date, periodStart:date, periodEnd:date,
    totalRevenue:400, totalTheoreticalCost:140, lineCount:1, unmatchedDishNames:[],
    lines:[{id:"history-line",rawDishName:"Hamburguesa",recipeId:`${BIZ}-burger`,quantity:2,unitPrice:200,revenue:400,theoreticalCost:140,date}],
  }
  const insert = await db.from("sales_imports").insert({id:saleId,business_id:BIZ,owner_id:env.E2E_OWNER_ID,data:payload})
  if(insert.error) throw insert.error
  try {
    await setFeatures(["recipes","ingredients","manual_sales","sales_history","parts_v1","access_v2","pdf.sales_history"])
    const member = await signIn(env.E2E_SECOND_EMAIL, env.E2E_SECOND_PASSWORD)
    expect((await member.rpc("member_sees_costs",{target_business_id:BIZ})).data).toBe(false)
    expect((await member.from("sales_imports").select("id").eq("id",saleId)).data??[]).toEqual([])
    const result = await teamData(member,env.E2E_SECOND_ID)({op:"read",table:"sales_imports",businessId:BIZ})
    expect(result.status).toBe(200)
    const row=(result.body.rows as TeamRow[]).find(x=>x.id===saleId)
    expect(row?.data).toMatchObject({totalRevenue:400,totalTheoreticalCost:0,lines:[{quantity:2,revenue:400,unitPrice:200,theoreticalCost:0}]})
    // Existing plan/role contract (0044): Panorama is intrinsically cost-bearing,
    // so the user's report grant must not be reinterpreted as a no-cost grant.
    await setFeatures(["stats_panorama","parts_v1","access_v2"])
    expect((await member.rpc("member_sees_costs",{target_business_id:BIZ})).data).toBe(true)
    const direct=await member.from("sales_imports").select("data").eq("id",saleId).single()
    expect(direct.data?.data).toMatchObject({totalRevenue:400,totalTheoreticalCost:140})
  } finally {
    await setFeatures(COOK)
    await db.from("sales_imports").delete().eq("id",saleId)
  }
})
