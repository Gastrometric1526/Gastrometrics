"use client"

/**
 * Encargos y clientes (docs/445). Viven en `pos_data` (kind «config»), sin migración nueva:
 *   `<espacio>::booking::<id>`  y  `<espacio>::customer::<id>`
 * Un encargo se guarda con versión (`rev`); si otro aparato lo cambió, se juntan los cambios.
 */
import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { currentSpace, isMissingTable, PosConflictError } from "@/lib/storage/pos"
import { savePosSaleToDay } from "@/lib/storage/sales-imports"
import { mergeBooking, mergeMoneyIntoDay } from "@/lib/bookings"
import { posDayId } from "@/lib/pos-rows"
import { formatDate, toIsoDate } from "@/lib/date-format"
import type { Booking, Customer } from "@/types/booking"
import type { DayMoney, SalesImport } from "@/types/sales-import"

const toDbBusinessId = (businessId?: string | null) => (!businessId || businessId === "main" ? null : businessId)
const PAGE = 1000

async function readAll<T extends { id: string }>(name: "booking" | "customer", businessId?: string | null): Promise<T[]> {
  const prefix = `${await currentSpace(businessId)}::${name}::`
  const out: T[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await getSupabaseBrowserClient().from("pos_data").select("id, data").like("id", `${prefix}%`).order("id").range(from, from + PAGE - 1)
    if (error) {
      if (isMissingTable(error)) return []
      throw error
    }
    for (const r of data ?? []) out.push({ ...(r.data as unknown as T), id: r.id.slice(prefix.length) })
    if ((data ?? []).length < PAGE) return out
  }
}

export async function fetchBookings(businessId?: string | null): Promise<{ bookings: Booking[]; customers: Customer[] }> {
  const [bookings, customers] = await Promise.all([readAll<Booking>("booking", businessId), readAll<Customer>("customer", businessId)])
  return { bookings, customers: customers.sort((a, b) => a.name.localeCompare(b.name)) }
}

// The production view supplies only preparation data, not the full customer record.
type ProductionRpc = { rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }> }

export async function fetchBookingsForProduction(businessId?: string | null): Promise<{ bookings: Booking[] }> {
  const db = getSupabaseBrowserClient() as unknown as ProductionRpc
  const { data, error } = await db.rpc("pos_bookings_for_production", { p_business: toDbBusinessId(businessId) })
  if (error) throw error
  return { bookings: data as Booking[] }
}

export async function markBookingReadyForProduction(id: string, businessId?: string | null): Promise<boolean> {
  const db = getSupabaseBrowserClient() as unknown as ProductionRpc
  const { data, error } = await db.rpc("pos_mark_booking_ready", { p_business: toDbBusinessId(businessId), p_booking_id: id })
  if (error) throw error
  return data === true
}

async function userId(): Promise<string> {
  const { data } = await getSupabaseBrowserClient().auth.getUser()
  if (!data.user) throw new Error("no-session")
  return data.user.id
}

export async function saveCustomer(customer: Customer, businessId?: string | null): Promise<void> {
  const { id, ...data } = customer
  const { error } = await getSupabaseBrowserClient().from("pos_data").upsert({
    id: `${await currentSpace(businessId)}::customer::${id}`, kind: "config", business_id: toDbBusinessId(businessId), owner_id: await userId(), updated_at: new Date().toISOString(),
    data: data as unknown as Record<string, unknown>,
  })
  if (error) throw error
}

export async function deleteCustomer(id: string, businessId?: string | null): Promise<void> {
  const { error } = await getSupabaseBrowserClient().from("pos_data").delete().eq("id", `${await currentSpace(businessId)}::customer::${id}`)
  if (error) throw error
}

/**
 * Guarda un encargo. Devuelve cómo quedó: si otro aparato lo cambió en el medio, con los dos
 * cambios juntos (o tal como está allá, si ya se entregó o se canceló).
 */
export async function saveBooking(base: Booking | null, mine: Booking, businessId?: string | null): Promise<Booking> {
  const supabase = getSupabaseBrowserClient()
  const rowId = `${await currentSpace(businessId)}::booking::${mine.id}`
  let rev = base?.rev ?? null
  let candidate = mine
  for (let attempt = 0; attempt < 4; attempt++) {
    const next: Booking = { ...candidate, rev: (rev ?? 0) + 1 }
    const { id: _id, ...data } = next
    const row = { kind: "config" as const, updated_at: new Date().toISOString(), data: data as unknown as Record<string, unknown> }
    if (rev === null) {
      const { error } = await supabase.from("pos_data").insert({ id: rowId, ...row, business_id: toDbBusinessId(businessId), owner_id: await userId() })
      if (!error) return next
      if (error.code !== "23505") throw error
    } else {
      const { data: updated, error } = await supabase.from("pos_data").update(row).eq("id", rowId).eq("data->>rev", String(rev)).select("id")
      if (error) throw error
      if (updated?.length) return next
    }
    const { data: current, error } = await supabase.from("pos_data").select("data").eq("id", rowId).maybeSingle()
    if (error) throw error
    if (!current) throw new PosConflictError()
    const theirs = { ...(current.data as unknown as Booking), id: mine.id }
    // Mi propio guardado que sí llegó aunque la respuesta se perdió.
    if (theirs.updatedAt === mine.updatedAt) return theirs
    candidate = mergeBooking(base, mine, theirs)
    if (candidate === theirs) return theirs
    rev = theirs.rev ?? null
  }
  throw new PosConflictError()
}

export async function deleteBooking(id: string, businessId?: string | null): Promise<void> {
  const { error } = await getSupabaseBrowserClient().from("pos_data").delete().eq("id", `${await currentSpace(businessId)}::booking::${id}`)
  if (error) throw error
}

type DayContext = { id: string; businessId: string; isoDate: string; fileName: string }

/** Suma algo al registro de ventas de un día, con el mismo guardado seguro del cobro del POS. */
export async function saveToDay(day: string, businessId: string, label: string, build: (current: SalesImport | null, ctx: DayContext) => SalesImport): Promise<void> {
  const start = new Date(`${day}T00:00:00`)
  const id = posDayId(businessId, await userId(), day)
  const ctx: DayContext = { id, businessId, isoDate: start.toISOString(), fileName: `${label} — ${formatDate(start)}` }
  await savePosSaleToDay(
    businessId,
    (list) => list.find((i) => i.source === "manual" && !!i.periodStart && toIsoDate(new Date(i.periodStart)) === day) ?? null,
    (current) => build(current, ctx),
    id,
  )
}

export function saveDayMoney(day: string, money: DayMoney, businessId: string, label: string): Promise<void> {
  return saveToDay(day, businessId, label, (current, ctx) => mergeMoneyIntoDay(current, money, ctx))
}

