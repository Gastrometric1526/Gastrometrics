/**
 * Costos protegidos en el servidor (docs/381), contra la base local de verdad (migración 0044).
 *
 * El dueño (cuenta e2e) arma un negocio con un ingrediente, una receta y una venta. La segunda
 * cuenta (e2e-equipo) entra como invitada:
 * - sin «Ver costos»: la base no le da la fila (ni leer ni escribir directo); por el servicio de
 *   /api/team/data recibe los datos con costos en 0, y al guardar los costos se conservan;
 * - con «Ver costos», con un módulo que los necesita o siendo de antes de las partes: lee todo;
 * - el dueño siempre lee todo.
 * No usa el navegador: prueba la base y el servicio (lib/services/team-data.ts) con las mismas
 * funciones de la base que usa la ruta. Al final borra lo que creó.
 */

import { test, expect } from "@playwright/test"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import { isLocal, localEnv } from "./fixtures"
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
  for (const t of ["sales_imports", "recipes", "ingredients"]) await db.from(t).delete().eq("business_id", BIZ)
  await db.from("business_members").delete().eq("business_id", BIZ)
  await db.from("team_members").delete().eq("id", TEAM_ROW)
  await db.from("businesses").delete().eq("id", BIZ)
})

test("invitada sin «Ver costos»: la base no le da la fila; el servidor se la da sin costos", async () => {
  await setFeatures(["recipes", "ingredients", "pos", "manual_sales", "parts_v1", "pos.orders", "pos.charge"])
  const member = await signIn(env.E2E_SECOND_EMAIL, env.E2E_SECOND_PASSWORD)
  expect((await member.rpc("is_business_member", { target_business_id: BIZ })).data).toBe(true)
  expect((await member.rpc("member_sees_costs", { target_business_id: BIZ })).data).toBe(false)

  for (const table of ["recipes", "ingredients", "sales_imports"]) {
    const { data } = await member.from(table).select("*").eq("business_id", BIZ)
    expect(data ?? [], `${table} directo`).toEqual([])
  }
  expect((await member.from("businesses").select("*").eq("id", BIZ)).data ?? []).toEqual([])
  // Tampoco puede escribir directo (con datos recortados borraría los costos).
  await member.from("recipes").update({ name: "Cambiada" }).eq("id", `${BIZ}-burger`)
  expect((await admin().from("recipes").select("name").eq("id", `${BIZ}-burger`).single()).data?.name).toBe("Hamburguesa")

  const call = teamData(member, env.E2E_SECOND_ID)
  const read = await call({ op: "read", table: "recipes", businessId: BIZ })
  expect(read.status).toBe(200)
  const [recipe] = read.body.rows as TeamRow[]
  expect(recipe.data).toMatchObject({ costPerServing: 0, totalCost: 0, unitPrice: 200, procedure: ["Armar"] })
  const ingredients = (await call({ op: "read", table: "ingredients", businessId: BIZ })).body.rows as TeamRow[]
  expect(JSON.stringify(ingredients)).not.toContain("350")
  const business = (await call({ op: "read", table: "businesses", businessId: BIZ })).body.rows as TeamRow[]
  expect(business[0].data).toMatchObject({ expenses: { rent: 0 }, targetFoodCostPercent: 0 })

  // Guarda la receta como la manda la pantalla (costos en 0, pasos nuevos): los costos quedan.
  const saved = await call({ op: "upsert", table: "recipes", businessId: BIZ, rows: [{ ...recipe, data: { ...recipe.data, procedure: ["Armar", "Servir"] } }] })
  expect(saved.status).toBe(200)
  const after = (await admin().from("recipes").select("data").eq("id", `${BIZ}-burger`).single()).data?.data as Record<string, unknown>
  expect(after).toMatchObject({ costPerServing: 70, totalCost: 70, unitPrice: 200, procedure: ["Armar", "Servir"] })

  // Venta anotada por la invitada: el costo lo pone el servidor.
  const sale = await call({
    op: "upsert",
    table: "sales_imports",
    businessId: BIZ,
    rows: [{ id: `${BIZ}-venta`, business_id: BIZ, data: { lines: [{ id: "a", rawDishName: "Hamburguesa", recipeId: `${BIZ}-burger`, quantity: 2, unitPrice: 200, revenue: 400, theoreticalCost: 0 }], totalRevenue: 400, totalTheoreticalCost: 0 } }],
  })
  expect(sale.status).toBe(200)
  const saleData = (await admin().from("sales_imports").select("data").eq("id", `${BIZ}-venta`).single()).data?.data as { totalTheoreticalCost: number }
  expect(saleData.totalTheoreticalCost).toBe(140)
})

test("con «Ver costos», con un módulo que los necesita o siendo de antes: lee todo", async () => {
  for (const features of [
    ["recipes", "parts_v1", "info.costs"],
    ["recipes", "inventory", "parts_v1"],
    ["recipes", "pos"],
  ]) {
    await setFeatures(features)
    const member = await signIn(env.E2E_SECOND_EMAIL, env.E2E_SECOND_PASSWORD)
    expect((await member.rpc("member_sees_costs", { target_business_id: BIZ })).data, features.join(",")).toBe(true)
    const { data } = await member.from("recipes").select("data").eq("business_id", BIZ)
    expect((data?.[0]?.data as { costPerServing?: number })?.costPerServing, features.join(",")).toBe(70)
    // Quien ve costos no pasa por el servidor recortado.
    expect((await teamData(member, env.E2E_SECOND_ID)({ op: "read", table: "recipes", businessId: BIZ })).status).toBe(409)
  }
})

test("el dueño siempre lee todo", async () => {
  const owner = await signIn(env.E2E_EMAIL, env.E2E_PASSWORD)
  expect((await owner.rpc("member_sees_costs", { target_business_id: BIZ })).data).toBe(true)
  const { data } = await owner.from("ingredients").select("data").eq("business_id", BIZ)
  expect((data?.[0]?.data as { pricing: { purchasePrice: number } }).pricing.purchasePrice).toBe(350)
})
