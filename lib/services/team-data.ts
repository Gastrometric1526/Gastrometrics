/**
 * Lecturas y escrituras de un invitado sin «Ver costos» (docs/381), del lado del servidor.
 *
 * La ruta /api/team/data comprueba quién llama y pasa por aquí. Separado de la ruta (con el
 * acceso y la base como dependencias) para probarlo sin Supabase: team-data.test.ts.
 *
 * - Leer: las filas del negocio con los costos en 0 (`redactCostData`).
 * - Guardar recetas o ingredientes: conserva lo que no puede cambiar (`mergeCostlessWrite`).
 * - Guardar ventas: el costo de cada línea lo pone el servidor (`fillSaleCosts`).
 * - Nunca toca una fila de otro negocio, ni deja escribir sin el módulo (las mismas reglas que
 *   las políticas de la base, migraciones 0011 y 0035).
 */

import type { Menu } from "@/lib/types/menus"
import type { Recipe } from "@/types/recipe"
import type { SalesImport } from "@/types/sales-import"
import { CostlessWriteError, isCostlessTable, mergeCostlessWrite, redactCostData, type CostlessTable } from "@/lib/team-costs"
import { normalizeChannelProfile } from "@/lib/sales-channels"
import { fillSaleCosts } from "@/lib/sale-costs"
import { withProducts } from "@/lib/products"
import type { Ingredient } from "@/types/ingredient"
import type { Product } from "@/types/product"

export interface TeamRow {
  id: string
  business_id: string | null
  owner_id?: string
  data: Record<string, unknown>
  [column: string]: unknown
}

/** Lo que el servidor sabe de quien llama (con su propia sesión, por las funciones de la base). */
export interface TeamDataAccess {
  isMember(businessId: string): Promise<boolean>
  seesCosts(businessId: string): Promise<boolean>
  hasFeature(businessId: string, feature: string): Promise<boolean>
}

/** La base, sin políticas (service role). */
export interface TeamDataStore {
  /** Filas del negocio (en `businesses`, la fila del negocio). */
  select(table: string, businessId: string): Promise<TeamRow[]>
  byIds(table: string, ids: string[]): Promise<TeamRow[]>
  upsert(table: string, rows: TeamRow[]): Promise<void>
  /** false si ya existe una fila con ese id. */
  insert(table: string, row: TeamRow): Promise<boolean>
  /** Cambia `data` solo si `posRev` sigue igual (docs/275); false si alguien guardó en el medio. */
  updateIfRev(table: string, id: string, data: Record<string, unknown>, expectedRev: number | null): Promise<boolean>
  remove(table: string, ids: string[]): Promise<void>
}

export type TeamDataRequest =
  | { op: "read"; table: CostlessTable; businessId: string }
  | { op: "upsert"; table: CostlessTable; businessId: string; rows: TeamRow[] }
  | { op: "insert"; table: CostlessTable; businessId: string; row: TeamRow }
  | { op: "update_if_rev"; table: CostlessTable; businessId: string; row: TeamRow; expectedRev: number | null }
  | { op: "delete"; table: CostlessTable; businessId: string; ids: string[] }

export interface TeamDataResult {
  status: number
  body: Record<string, unknown>
}

/** Qué módulo deja escribir cada tabla (como las políticas `<tabla>_member_*`). */
const WRITE_FEATURES: Partial<Record<CostlessTable, string[]>> = {
  recipes: ["recipes"],
  ingredients: ["ingredients"],
  sales_imports: ["stats_finance", "manual_sales", "invoices"],
}

/** Columnas propias de la tabla que puede cambiar (además de `data`). */
const EDITABLE_COLUMNS: Partial<Record<CostlessTable, string[]>> = {
  recipes: ["name", "classification"],
  ingredients: ["name", "category"],
}

const fail = (status: number, error: string): TeamDataResult => ({ status, body: { error } })

function rowRecipe(row: TeamRow): Recipe {
  return { ...(row.data as object), id: row.id, name: row.name, classification: row.classification } as unknown as Recipe
}

function asImport(row: TeamRow | { id: string; data: Record<string, unknown> }): SalesImport {
  return { ...(row.data as object), id: row.id } as unknown as SalesImport
}

function importData(imp: SalesImport): Record<string, unknown> {
  const { id: _id, ...rest } = imp
  return rest as unknown as Record<string, unknown>
}

export async function handleTeamData(
  req: TeamDataRequest,
  userId: string,
  access: TeamDataAccess,
  store: TeamDataStore,
  loadMenus: (businessId: string) => Promise<Menu[]>,
): Promise<TeamDataResult> {
  if (!req || !isCostlessTable(req.table) || typeof req.businessId !== "string" || !req.businessId) return fail(400, "bad_request")
  const { table, businessId } = req
  if (!(await access.isMember(businessId))) return fail(403, "not_member")
  // Quien ve costos lee y guarda directo (como siempre): esta ruta es solo para quien no.
  if (await access.seesCosts(businessId)) return fail(409, "sees_costs")

  if (req.op === "read") {
    const rows = await store.select(table, businessId)
    return { status: 200, body: { rows: rows.map((r) => ({ ...r, data: redactCostData(table, r.data ?? {}) })) } }
  }

  const features = WRITE_FEATURES[table]
  if (!features) return fail(403, "no_write")
  let allowed = false
  for (const f of features) if (await access.hasFeature(businessId, f)) allowed = true
  if (!allowed) return fail(403, "no_feature")

  const recipesAndMenus = async () => {
    const [recipeRows, menus, productRows, businessRows] = await Promise.all([store.select("recipes", businessId), loadMenus(businessId), store.select("products", businessId), store.select("businesses", businessId)])
    const recipes = recipeRows.map(rowRecipe)
    const profile = normalizeChannelProfile(businessRows[0]?.data?.channelProfile)
    if (!productRows.length) return { recipes, menus, profile }
    // Productos sin receta (docs/438): su costo también lo pone el servidor.
    const ingredients = (await store.select("ingredients", businessId)).map((r) => ({ ...r.data, id: r.id }) as unknown as Ingredient)
    const products = productRows.map((r) => ({ ...r.data, id: r.id, name: r.name }) as unknown as Product)
    return { recipes: withProducts(recipes, products, ingredients), menus, profile }
  }

  if (req.op === "delete") {
    // Borrar una receta la manda a la papelera del dueño con sus costos: sin verlos, no se borra.
    if (table === "recipes") return fail(403, "costs_required")
    const ids = Array.isArray(req.ids) ? req.ids.filter((x) => typeof x === "string") : []
    if (!ids.length) return { status: 200, body: { ok: true } }
    const found = await store.byIds(table, ids)
    if (found.some((r) => r.business_id !== businessId)) return fail(403, "other_business")
    await store.remove(table, found.map((r) => r.id))
    return { status: 200, body: { ok: true } }
  }

  if (req.op === "insert" || req.op === "update_if_rev") {
    if (table !== "sales_imports" || !req.row?.id) return fail(400, "bad_request")
    const [existing] = await store.byIds(table, [req.row.id])
    if (existing && existing.business_id !== businessId) return fail(403, "other_business")
    const { recipes, menus, profile } = await recipesAndMenus()
    if (req.op === "insert") {
      if (existing) return { status: 200, body: { conflict: true } }
      const filled = fillSaleCosts(asImport(req.row), null, recipes, menus, profile)
      const ok = await store.insert(table, { id: req.row.id, business_id: businessId, owner_id: userId, data: importData(filled) })
      return { status: 200, body: ok ? { ok: true } : { conflict: true } }
    }
    if (!existing) return { status: 200, body: { applied: false } }
    const filled = fillSaleCosts(asImport(req.row), asImport(existing), recipes, menus, profile)
    const applied = await store.updateIfRev(table, req.row.id, importData(filled), req.expectedRev ?? null)
    return { status: 200, body: { applied } }
  }

  if (req.op !== "upsert" || !Array.isArray(req.rows)) return fail(400, "bad_request")
  const rows = req.rows.filter((r) => r && typeof r.id === "string")
  if (!rows.length) return { status: 200, body: { ok: true } }
  const old = new Map((await store.byIds(table, rows.map((r) => r.id))).map((r) => [r.id, r]))
  if ([...old.values()].some((r) => r.business_id !== businessId)) return fail(403, "other_business")

  const sale = table === "sales_imports" ? await recipesAndMenus() : null
  const out: TeamRow[] = []
  try {
    for (const row of rows) {
      const before = old.get(row.id) ?? null
      const next = (row.data ?? {}) as Record<string, unknown>
      let data: Record<string, unknown>
      if (sale) data = importData(fillSaleCosts(asImport(row), before ? asImport(before) : null, sale.recipes, sale.menus, sale.profile))
      else data = mergeCostlessWrite(table as "recipes" | "ingredients", before ? before.data : null, next)

      const columns: Record<string, unknown> = {}
      for (const c of EDITABLE_COLUMNS[table] ?? []) if (c in row) columns[c] = row[c]
      out.push(
        before
          ? { ...before, ...columns, data }
          : { ...columns, ...(table === "recipes" ? { is_sub_recipe: !!row.is_sub_recipe } : {}), id: row.id, business_id: businessId, owner_id: userId, data },
      )
    }
  } catch (error) {
    if (error instanceof CostlessWriteError) return fail(403, "costs_required")
    throw error
  }
  await store.upsert(table, out)
  return { status: 200, body: { ok: true } }
}
