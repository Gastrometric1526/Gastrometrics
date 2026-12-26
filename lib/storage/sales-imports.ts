/**
 * Importación de ventas del POS — migrado a Supabase real (ver docs/60 y el
 * comentario de cabecera de lib/storage/purchase-orders.ts para el patrón general:
 * caché reactiva por negocio, getXxx síncrono, saveXxx/addXxx/deleteXxx async).
 */

import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { selectAllById } from "@/lib/supabase/select-all-by-id"
import { emitValueMoment } from "@/lib/feedback/ask-store"
import { spaceKey } from "@/lib/pos-rows"
import { createBusinessScopedCache } from "./supabase-cache"
import { teamDelete, teamInsertSale, teamRead, teamUpdateSaleIfRev, teamUpsert, usesTeamRoute, type TeamRouteRow } from "./team-data"
import type { Database } from "@/types/database"
import type { SalesImport, POSColumnMapping, DishNameMapping } from "@/types/sales-import"

type SalesImportRow = Database["public"]["Tables"]["sales_imports"]["Row"]
type POSColumnMappingRow = Database["public"]["Tables"]["pos_column_mappings"]["Row"]
type DishNameMappingRow = Database["public"]["Tables"]["dish_name_mappings"]["Row"]

const importsCache = createBusinessScopedCache<SalesImport>()
const columnMappingCache = createBusinessScopedCache<POSColumnMapping>()
const dishMappingsCache = createBusinessScopedCache<DishNameMapping>()

function dbId(businessId?: string | null): string {
  return businessId || "main"
}
function toDbBusinessId(businessId?: string | null): string | null {
  return !businessId || businessId === "main" ? null : businessId
}

function rowToImport(row: SalesImportRow): SalesImport {
  return { ...(row.data as unknown as SalesImport), id: row.id }
}
function rowToMapping(row: POSColumnMappingRow): POSColumnMapping {
  const data = row.data as unknown as Partial<POSColumnMapping>
  // Compatibilidad con filas guardadas antes de que existiera el id/nombre de
  // plantilla (una sola plantilla por negocio, sin nombre): se les da un id y
  // nombre de reemplazo para que sigan funcionando como "la plantilla de antes",
  // en vez de romper al leerlas.
  return {
    id: data.id || row.id,
    name: data.name || "Mapeo guardado",
    businessId: data.businessId || "",
    dateColumn: data.dateColumn ?? null,
    dishColumn: data.dishColumn || "",
    quantityColumn: data.quantityColumn || "",
    priceColumn: data.priceColumn ?? null,
    dateFormat: data.dateFormat || "auto",
    updatedAt: data.updatedAt || new Date().toISOString(),
  }
}
function rowToDishMapping(row: DishNameMappingRow): DishNameMapping {
  return row.data as unknown as DishNameMapping
}

async function currentUserId(): Promise<string | null> {
  const supabase = getSupabaseBrowserClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  return user?.id ?? null
}

// ============== SALES IMPORTS ==============

async function fetchImports(businessId: string): Promise<SalesImport[]> {
  const dbBusinessId = toDbBusinessId(businessId)
  // Invitado sin «Ver costos» (docs/381): por el servidor, sin el costo de cada venta.
  if (dbBusinessId && (await usesTeamRoute(dbBusinessId, true))) {
    const rows = await teamRead("sales_imports", dbBusinessId)
    const at = (r: TeamRouteRow) => String(r.created_at ?? "")
    return rows.sort((a, b) => (at(a) < at(b) ? 1 : at(a) > at(b) ? -1 : 0)).map((r) => rowToImport(r as unknown as SalesImportRow))
  }
  const supabase = getSupabaseBrowserClient()
  try {
    const rows = await selectAllById<SalesImportRow>(() => {
      const query = supabase.from("sales_imports").select("*")
      return dbBusinessId === null ? query.is("business_id", null) : query.eq("business_id", dbBusinessId)
    })
    rows.sort((a, b) => a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0)
    return rows.map(rowToImport)
  } catch (error) {
    console.error("[SalesImports] Error cargando importaciones:", error)
    throw error
  }
}

export function ensureSalesImportsLoaded(businessId?: string | null): Promise<void> {
  return importsCache.ensureLoaded(businessId, () => fetchImports(dbId(businessId)))
}

export function useSalesImports(businessId?: string | null): SalesImport[] {
  return importsCache.useCached(businessId, () => fetchImports(dbId(businessId)))
}
export function useSalesImportsLoaded(businessId?: string | null): boolean {
  return importsCache.useLoaded(businessId)
}

export function getSalesImports(businessId?: string | null): SalesImport[] {
  return importsCache.getSnapshot(businessId)
}

export async function addSalesImport(salesImport: SalesImport, businessId?: string | null): Promise<void> {
  const ownerId = await currentUserId()
  if (!ownerId) {
    console.error("[SalesImports] No hay sesión — no se pudo guardar en Supabase.")
    return
  }

  importsCache.mutateSnapshot(businessId, (list) => [salesImport, ...list])

  const supabase = getSupabaseBrowserClient()
  const { id, ...rest } = salesImport
  const dbBusinessId = toDbBusinessId(businessId)
  if (dbBusinessId && (await usesTeamRoute(dbBusinessId))) {
    // El costo de cada línea lo pone el servidor (docs/381).
    await teamUpsert("sales_imports", dbBusinessId, [{ id, business_id: dbBusinessId, owner_id: ownerId, data: rest as unknown as Record<string, unknown> }]).then(
      () => emitValueMoment("first_sales_import"),
      (error) => importsCache.saveFailed(businessId, "sales_imports", error),
    )
    return
  }
  const { error } = await supabase
    .from("sales_imports")
    .insert({ id, business_id: toDbBusinessId(businessId), owner_id: ownerId, data: rest })
  if (error) await importsCache.saveFailed(businessId, "sales_imports", error)
  else emitValueMoment("first_sales_import") // pregunta corta «¿qué sistema de caja usas?» (docs/230)
}

export async function updateSalesImport(salesImport: SalesImport, businessId?: string | null): Promise<void> {
  importsCache.mutateSnapshot(businessId, (list) => list.map((i) => (i.id === salesImport.id ? salesImport : i)))

  const { id, ...rest } = salesImport
  const dbBusinessId = toDbBusinessId(businessId)
  if (dbBusinessId && (await usesTeamRoute(dbBusinessId))) {
    await teamUpsert("sales_imports", dbBusinessId, [{ id, business_id: dbBusinessId, data: rest as unknown as Record<string, unknown> }]).catch((error) => importsCache.saveFailed(businessId, "sales_imports", error))
    return
  }
  const supabase = getSupabaseBrowserClient()
  const { error } = await supabase.from("sales_imports").update({ data: rest }).eq("id", id)
  if (error) await importsCache.saveFailed(businessId, "sales_imports", error)
}

export async function deleteSalesImport(id: string, businessId?: string | null): Promise<void> {
  importsCache.mutateSnapshot(businessId, (list) => list.filter((i) => i.id !== id))

  const dbBusinessId = toDbBusinessId(businessId)
  if (dbBusinessId && (await usesTeamRoute(dbBusinessId))) {
    await teamDelete("sales_imports", dbBusinessId, [id]).catch((error) => importsCache.saveFailed(businessId, "sales_imports", error))
    return
  }
  const supabase = getSupabaseBrowserClient()
  const { error } = await supabase.from("sales_imports").delete().eq("id", id)
  if (error) await importsCache.saveFailed(businessId, "sales_imports", error)
}

// ============== MAPEO DE COLUMNAS DEL POS (varias plantillas por negocio) ==============
// Antes había una sola fila por negocio (id = businessId); ahora puede haber varias,
// una por plantilla con nombre, con id compuesto `${businessId}::${templateId}` —
// mismo patrón que ya usa dish_name_mappings más abajo. Una fila vieja de antes de
// este cambio (id = businessId a secas) se sigue leyendo bien: la filtra el índice
// por business_id, no la forma del id.

async function fetchColumnMappings(businessId: string): Promise<POSColumnMapping[]> {
  const supabase = getSupabaseBrowserClient()
  const dbBusinessId = toDbBusinessId(businessId)
  try {
    const rows = await selectAllById<POSColumnMappingRow>(() => {
      const query = supabase.from("pos_column_mappings").select("*")
      return dbBusinessId === null ? query.is("business_id", null) : query.eq("business_id", dbBusinessId)
    })
    return rows.map(rowToMapping)
  } catch (error) {
    console.error("[SalesImports] Error cargando las plantillas de mapeo:", error)
    throw error
  }
}

export function ensurePOSColumnMappingLoaded(businessId?: string | null): Promise<void> {
  return columnMappingCache.ensureLoaded(businessId, () => fetchColumnMappings(dbId(businessId)))
}

/** Todas las plantillas de mapeo guardadas para este negocio. */
export function getPOSColumnMappings(businessId?: string | null): POSColumnMapping[] {
  return columnMappingCache.getSnapshot(businessId)
}

export async function savePOSColumnMapping(mapping: POSColumnMapping, businessId?: string | null): Promise<void> {
  const ownerId = await currentUserId()
  if (!ownerId) {
    console.error("[SalesImports] No hay sesión — no se pudo guardar la plantilla en Supabase.")
    return
  }

  columnMappingCache.mutateSnapshot(businessId, (list) => [...list.filter((m) => m.id !== mapping.id), mapping])

  const supabase = getSupabaseBrowserClient()
  const { error } = await supabase.from("pos_column_mappings").upsert({
    id: `${dbId(businessId)}::${mapping.id}`,
    business_id: toDbBusinessId(businessId),
    owner_id: ownerId,
    updated_at: new Date().toISOString(),
    data: mapping as unknown as Record<string, unknown>,
  })
  if (error) await columnMappingCache.saveFailed(businessId, "pos_column_mappings", error)
}

export async function deletePOSColumnMapping(id: string, businessId?: string | null): Promise<void> {
  columnMappingCache.mutateSnapshot(businessId, (list) => list.filter((m) => m.id !== id))

  const supabase = getSupabaseBrowserClient()
  const { error } = await supabase.from("pos_column_mappings").delete().eq("id", `${dbId(businessId)}::${id}`)
  if (error) await columnMappingCache.saveFailed(businessId, "pos_column_mappings", error)
}

// ============== EMPAREJAMIENTO PLATO -> RECETA (lista por negocio) ==============

async function fetchDishMappings(businessId: string): Promise<DishNameMapping[]> {
  const supabase = getSupabaseBrowserClient()
  const dbBusinessId = toDbBusinessId(businessId)
  try {
    const rows = await selectAllById<DishNameMappingRow>(() => {
      const query = supabase.from("dish_name_mappings").select("*")
      return dbBusinessId === null ? query.is("business_id", null) : query.eq("business_id", dbBusinessId)
    })
    // Lo guardado antes con «main::» va primero: si el mismo plato se volvió a guardar, gana lo nuevo (docs/445).
    rows.sort((a, b) => Number(b.id.startsWith("main::")) - Number(a.id.startsWith("main::")))
    return [...new Map(rows.map(rowToDishMapping).map((m) => [m.normalizedPosName, m])).values()]
  } catch (error) {
    console.error("[SalesImports] Error cargando emparejamientos de plato:", error)
    throw error
  }
}

export function ensureDishNameMappingsLoaded(businessId?: string | null): Promise<void> {
  return dishMappingsCache.ensureLoaded(businessId, () => fetchDishMappings(dbId(businessId)))
}

export function getDishNameMappings(businessId?: string | null): DishNameMapping[] {
  return dishMappingsCache.getSnapshot(businessId)
}

export async function saveDishNameMapping(mapping: DishNameMapping, businessId?: string | null): Promise<void> {
  const ownerId = await currentUserId()
  if (!ownerId) {
    console.error("[SalesImports] No hay sesión — no se pudo guardar el emparejamiento en Supabase.")
    return
  }

  dishMappingsCache.mutateSnapshot(businessId, (list) => [
    ...list.filter((m) => m.normalizedPosName !== mapping.normalizedPosName),
    mapping,
  ])

  const supabase = getSupabaseBrowserClient()
  const { error } = await supabase.from("dish_name_mappings").upsert({
    id: `${spaceKey(businessId, ownerId)}::${mapping.normalizedPosName}`,
    business_id: toDbBusinessId(businessId),
    owner_id: ownerId,
    updated_at: new Date().toISOString(),
    data: mapping as unknown as Record<string, unknown>,
  })
  if (error) await dishMappingsCache.saveFailed(businessId, "dish_name_mappings", error)
}

// ============== COBRO DEL POS (docs/275) ==============

/**
 * Suma una cuenta del POS al registro del día sin perder cuentas de otro aparato:
 * 1. relee del servidor los registros (no confía en la caché del aparato);
 * 2. busca el del día con `findDay` y arma el nuevo con `build` (si ya tiene la cuenta, no hace nada);
 * 3. guarda solo si nadie lo cambió en el medio (`posRev`); si no, vuelve a 1 (hasta 3 veces).
 * El registro nuevo del día usa un id fijo (`newDayId`), así dos aparatos no crean dos registros.
 */
export async function savePosSaleToDay(
  businessId: string | null | undefined,
  findDay: (imports: SalesImport[]) => SalesImport | null,
  build: (day: SalesImport | null) => SalesImport,
  newDayId: string,
): Promise<{ already: boolean; day: SalesImport }> {
  const ownerId = await currentUserId()
  if (!ownerId) throw new Error("no-session")
  const supabase = getSupabaseBrowserClient()
  for (let attempt = 0; attempt < 3; attempt++) {
    const fresh = await fetchImports(dbId(businessId))
    importsCache.mutateSnapshot(businessId, () => fresh)
    const day = findDay(fresh)
    const built = build(day)
    if (day && built === day) return { already: true, day }
    const next: SalesImport = { ...built, id: day?.id ?? newDayId, posRev: (day?.posRev ?? 0) + 1 }
    const { id, ...rest } = next
    const dbBusinessId = toDbBusinessId(businessId)
    if (dbBusinessId && (await usesTeamRoute(dbBusinessId))) {
      // Mesero o cajero sin «Ver costos» (docs/381): el servidor pone el costo de la cuenta.
      const row = { id, business_id: dbBusinessId, data: rest as unknown as Record<string, unknown> }
      const saved = !day ? await teamInsertSale(dbBusinessId, row) : await teamUpdateSaleIfRev(dbBusinessId, row, day.posRev ?? null)
      if (!saved) continue
      importsCache.mutateSnapshot(businessId, (list) => (list.some((i) => i.id === next.id) ? list.map((i) => (i.id === next.id ? next : i)) : [next, ...list]))
      return { already: false, day: next }
    }
    if (!day) {
      const { error } = await supabase
        .from("sales_imports")
        .insert({ id, business_id: toDbBusinessId(businessId), owner_id: ownerId, data: rest as unknown as Record<string, unknown> })
      if (error?.code === "23505") continue // otro aparato creó el día justo ahora: se relee y se suma ahí
      if (error) throw error
    } else {
      let update = supabase.from("sales_imports").update({ data: rest as unknown as Record<string, unknown> }).eq("id", id)
      update = day.posRev == null ? update.is("data->>posRev", null) : update.eq("data->>posRev", String(day.posRev))
      const { data, error } = await update.select("id")
      if (error) throw error
      if (!data || data.length === 0) continue // alguien guardó el día en el medio: se relee
    }
    importsCache.mutateSnapshot(businessId, (list) => (list.some((i) => i.id === next.id) ? list.map((i) => (i.id === next.id ? next : i)) : [next, ...list]))
    return { already: false, day: next }
  }
  throw new Error("pos-day-conflict")
}

// Strict fresh read for report exports: a failed load must not appear as an empty report.
export { fetchImports as fetchImportsForReport }
