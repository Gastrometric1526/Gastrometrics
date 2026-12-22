/**
 * Guardado del POS propio (docs/268) en la tabla `pos_data` (migración 0039). A diferencia
 * del resto de lib/storage no hay caché reactiva: el salón y la cocina se comparten entre
 * aparatos, así que la pantalla vuelve a leer cada pocos segundos (`fetchPosData`).
 * Pedidos: el último en guardar gana (cada cambio guarda el pedido completo).
 */

import { pickPosConfigRow, pickSpaceRow, spaceKey } from "@/lib/pos-rows"
import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { selectAllById } from "@/lib/supabase/select-all-by-id"
import type { Database } from "@/types/database"
import type { FloorPlan, PosConfig, PosOrder } from "@/types/pos"
import { orderWithoutCosts } from "@/lib/pos"
import type { StaffSchedule } from "@/lib/staff-schedule"

/** Comienzo del id de las filas de este espacio, único en toda la base (docs/445). */
export async function currentSpace(businessId?: string | null): Promise<string> {
  if (businessId && businessId !== "main") return businessId
  // De la sesión guardada en el aparato: esto corre en cada lectura.
  const { data } = await getSupabaseBrowserClient().auth.getSession()
  if (!data.session) throw new Error("no-session")
  return spaceKey(businessId, data.session.user.id)
}
const toDbBusinessId = (businessId?: string | null) => (!businessId || businessId === "main" ? null : businessId)

export interface PosData {
  floor: FloorPlan | null
  config: PosConfig | null
  orders: PosOrder[]
  /** La migración 0039 todavía no se corrió en esta base. */
  missingTable: boolean
}

/** Error de «la tabla no existe» (Postgres 42P01 o PostgREST PGRST205). */
export function isMissingTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false
  return error.code === "42P01" || error.code === "PGRST205" || /pos_data/.test(error.message || "") && /exist|find/i.test(error.message || "")
}

export async function fetchPosData(businessId?: string | null): Promise<PosData> {
  const supabase = getSupabaseBrowserClient()
  const dbBusinessId = toDbBusinessId(businessId)
  // Los encargos se leen aparte (lib/storage/bookings.ts): esto se repite cada pocos segundos.
  let rows: Database["public"]["Tables"]["pos_data"]["Row"][]
  try {
    rows = await selectAllById<Database["public"]["Tables"]["pos_data"]["Row"]>(() => {
      const query = supabase.from("pos_data").select("*").not("id", "like", "%::booking::%").not("id", "like", "%::customer::%")
      return dbBusinessId === null ? query.is("business_id", null) : query.eq("business_id", dbBusinessId)
    })
  } catch (error) {
    if (isMissingTable(error as { code?: string; message?: string } | null)) return { floor: null, config: null, orders: [], missingTable: true }
    throw error
  }
  const space = await currentSpace(businessId)
  const floorRow = pickSpaceRow(rows, space, "floor") ?? rows.find((r) => r.kind === "floor")
  // Por id exacto: en «config» también viven el horario, las estaciones y el plan de la MEP
  // (lib/pos-rows.ts, docs/441).
  const configRow = pickPosConfigRow(rows, space)
  return {
    floor: floorRow ? (floorRow.data as unknown as FloorPlan) : null,
    config: configRow ? (configRow.data as unknown as PosConfig) : null,
    orders: rows
      .filter((r) => r.kind === "order")
      .map((r) => ({ ...(r.data as unknown as PosOrder), id: r.id }))
      .sort((a, b) => a.openedAt.localeCompare(b.openedAt)),
    missingTable: false,
  }
}

async function upsertRow(id: string, kind: "floor" | "config" | "order", data: object, businessId?: string | null): Promise<void> {
  const supabase = getSupabaseBrowserClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error("no-session")
  const { error } = await supabase.from("pos_data").upsert({
    id,
    kind,
    business_id: toDbBusinessId(businessId),
    owner_id: user.id,
    updated_at: new Date().toISOString(),
    data: data as Record<string, unknown>,
  })
  if (error) throw error
}

export async function saveFloorPlan(plan: FloorPlan, businessId?: string | null): Promise<void> {
  return upsertRow(`${await currentSpace(businessId)}::floor`, "floor", plan, businessId)
}

export async function savePosConfig(config: PosConfig, businessId?: string | null): Promise<void> {
  return upsertRow(`${await currentSpace(businessId)}::config`, "config", config, businessId)
}

export function savePosOrder(order: PosOrder, businessId?: string | null): Promise<void> {
  const { id, ...rest } = orderWithoutCosts(order)
  return upsertRow(id, "order", rest, businessId)
}

export async function deletePosOrder(id: string): Promise<void> {
  const supabase = getSupabaseBrowserClient()
  const { error } = await supabase.from("pos_data").delete().eq("id", id)
  if (error) throw error
}

// ─── Guardado con versión y cola sin conexión (docs/275) ─────────────────────────

/** Otro aparato guardó este pedido entre que lo leí y quise guardarlo. */
export class PosConflictError extends Error {
  constructor() {
    super("pos-conflict")
  }
}

/** ¿Falló por la conexión (vale la pena reintentar más tarde)? */
export function isConnectionError(error: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true
  const message = String((error as { message?: string })?.message ?? error ?? "")
  return /failed to fetch|networkerror|network request failed|load failed|fetch failed|timeout/i.test(message)
}

/** Lee un pedido del servidor (null si ya no existe: se cobró o se liberó). */
export async function fetchPosOrder(id: string): Promise<PosOrder | null> {
  const supabase = getSupabaseBrowserClient()
  const { data, error } = await supabase.from("pos_data").select("id, data").eq("id", id).eq("kind", "order").maybeSingle()
  if (error) throw error
  return data ? { ...(data.data as unknown as PosOrder), id: data.id } : null
}

/**
 * Guarda un pedido solo si nadie lo cambió desde la versión `baseRev` (la que leí). Devuelve
 * el pedido con su versión nueva. Si otro aparato ya guardó, lanza `PosConflictError` y quien
 * llama junta los cambios (`mergeOrderEdit`) y vuelve a intentar.
 */
export async function savePosOrderVersioned(order: PosOrder, businessId: string | null | undefined, baseRev: number | null): Promise<PosOrder> {
  const supabase = getSupabaseBrowserClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error("no-session")
  const next: PosOrder = { ...order, rev: (baseRev ?? 0) + 1 }
  // Sin costos en el registro compartido del POS (docs/381): se calculan al cobrar.
  const { id, ...rest } = orderWithoutCosts(next)
  const row = { kind: "order" as const, updated_at: new Date().toISOString(), data: rest as unknown as Record<string, unknown> }
  let update = supabase.from("pos_data").update(row).eq("id", id)
  update = baseRev === null ? update.is("data->>rev", null) : update.eq("data->>rev", String(baseRev))
  const { data: updated, error } = await update.select("id")
  if (error) throw error
  if (updated && updated.length > 0) return next
  // Nada se actualizó: o el pedido es nuevo, o alguien lo cambió antes.
  const current = await fetchPosOrder(id)
  if (current) throw new PosConflictError()
  if (baseRev !== null) throw new PosConflictError() // ya no existe: se cobró o se liberó en otro aparato
  const { error: insertError } = await supabase
    .from("pos_data")
    .insert({ id, ...row, business_id: toDbBusinessId(businessId), owner_id: user.id })
  if (insertError) {
    if (insertError.code === "23505") throw new PosConflictError()
    throw insertError
  }
  return next
}

// ─── Horario del personal (docs/323) ─────────────────────────────────────────────
// Vive en `pos_data` con id `<negocio>::staff` (kind «config»): así lo escriben el dueño y
// las personas del equipo con el POS, sin otra migración. Quién ve y cambia el horario lo
// decide la parte «pos.schedule» de Equipo.


export async function fetchStaffSchedule(businessId?: string | null): Promise<StaffSchedule | null> {
  const supabase = getSupabaseBrowserClient()
  const space = await currentSpace(businessId)
  const { data: rows, error } = await supabase.from("pos_data").select("id, data").in("id", [`${space}::staff`, "main::staff"])
  if (error) {
    if (isMissingTable(error)) return null
    throw error
  }
  const d = pickSpaceRow(rows ?? [], space, "staff")?.data as unknown as StaffSchedule | undefined
  return d && Array.isArray(d.staff) && Array.isArray(d.shifts) ? { staff: d.staff, shifts: d.shifts } : null
}

export async function saveStaffSchedule(schedule: StaffSchedule, businessId?: string | null): Promise<void> {
  return upsertRow(`${await currentSpace(businessId)}::staff`, "config", schedule, businessId)
}
