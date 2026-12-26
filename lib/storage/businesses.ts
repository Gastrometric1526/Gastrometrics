/**
 * Business-specific storage operations — migrado a Supabase real (ver docs/52).
 *
 * getAllBusinesses() sigue siendo síncrona (lee de una caché en memoria, ver
 * lib/storage/supabase-cache.ts) para no obligar a reescribir cada pantalla que la
 * llama dentro de un useMemo — devuelve [] hasta que la primera carga real desde
 * Supabase resuelve. contexts/auth-context.tsx dispara esa carga apenas hay sesión
 * (ver refreshBusinesses ahí), así que en la práctica ya está poblada para cuando el
 * usuario llega a cualquier pantalla del dashboard.
 *
 * localStorage["businesses"] se sigue escribiendo como espejo de lectura — hay
 * bastantes archivos (dashboard, sidebar, hooks/use-business.ts, etc.) que todavía
 * parsean esa clave directo sin pasar por este módulo; mantenerla sincronizada evita
 * tener que tocar los 13 archivos de una vez. La fuente de verdad real es Supabase:
 * toda escritura (addBusiness/updateBusiness/deleteBusiness) va a la base de datos
 * primero, y el espejo en localStorage se actualiza después, nunca al revés.
 */

import type { Business, PricingMethod } from "@/types/business"
import { getAccountStorageScope, getFromStorage, saveToStorage, STORAGE_KEYS } from "./core"
import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { createBusinessScopedCache } from "./supabase-cache"
import { teamRead, usesTeamRoute } from "./team-data"
import type { Database } from "@/types/database"
import { emitValueMoment } from "@/lib/feedback/ask-store"

type BusinessRow = Database["public"]["Tables"]["businesses"]["Row"]

const cache = createBusinessScopedCache<Business>()
const CACHE_KEY = "__all_businesses__"

function rowToBusiness(row: BusinessRow): Business {
  return {
    ...(row.data as Partial<Business>),
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
    ownerId: row.owner_id,
  } as Business
}

function mirrorToLocalStorage(businesses: Business[]): void {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem("businesses", JSON.stringify(businesses))
  } catch (error) {
    console.error("[Businesses] Error espejando a localStorage:", error)
  }
}

// Only accepted cache snapshots may touch the legacy localStorage mirror. A stale network
// response rejected after invalidation/account change cannot repopulate the prior account.
// This also clears the mirror synchronously on reset, even with no mounted subscribers.
cache.subscribe(() => mirrorToLocalStorage(cache.getSnapshot(CACHE_KEY)))

async function fetchAllBusinesses(): Promise<Business[]> {
  const supabase = getSupabaseBrowserClient()
  const { data, error } = await supabase.from("businesses").select("*").order("created_at", { ascending: true })
  if (error) {
    console.error("[Businesses] Error cargando negocios:", error)
    throw error
  }
  const businesses = (data ?? []).map(rowToBusiness)
  // Negocios donde la persona es invitada sin «Ver costos» (docs/381): la base no le da la fila
  // directo; la pide al servidor, sin gastos ni porcentajes.
  const { data: memberships, error: membershipError } = await supabase.from("business_members").select("business_id")
  if (membershipError) throw membershipError
  const missing = [...new Set((memberships ?? []).map((m) => m.business_id as string))].filter((id) => !businesses.some((b) => b.id === id))
  for (const id of missing) {
    if (!(await usesTeamRoute(id, true))) continue
    // Do not publish a partial roster as loaded if a delegated business read fails.
    // The scoped cache will retain the prior accepted result and retry.
    businesses.push(...(await teamRead("businesses", id)).map((r) => rowToBusiness(r as unknown as BusinessRow)))
  }
  businesses.sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0))
  return businesses
}

/** Dispara (o refresca) la carga real desde Supabase — llamado desde auth-context.tsx. */
export function refreshBusinesses(): Promise<void> {
  return cache.refresh(CACHE_KEY, fetchAllBusinesses)
}

/** Hook reactivo — usar en vez de getAllBusinesses() dentro de useMemo en componentes. */
export function useAllBusinesses(enabled = true): Business[] {
  return cache.useCached(CACHE_KEY, fetchAllBusinesses, enabled)
}
export function useBusinessesLoaded(): boolean { return cache.useLoaded(CACHE_KEY) }

/**
 * Get all businesses (síncrono — lee la caché en memoria, ver el comentario de
 * cabecera de este archivo).
 */
export function getAllBusinesses(): Business[] {
  return cache.getSnapshot(CACHE_KEY)
}

/**
 * Get a single business by ID
 */
export function getBusinessById(businessId: string): Business | null {
  const businesses = getAllBusinesses()
  return businesses.find((b) => b.id === businessId) || null
}

/**
 * Add a new business
 */
export async function addBusiness(business: Business): Promise<Business> {
  const supabase = getSupabaseBrowserClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error("Debes iniciar sesión para crear un negocio.")

  const { id, name, createdAt, ownerId: _ownerId, ...rest } = business
  const { error } = await supabase.from("businesses").insert({
    id,
    owner_id: user.id,
    name,
    created_at: createdAt || new Date().toISOString(),
    data: rest,
  })
  if (error) throw error

  // Aviso al dueño del proyecto (docs/143). No bloquea ni rompe la creación: la ruta
  // verifica el negocio del lado del servidor y avisa una sola vez; `keepalive` deja que
  // la petición termine aunque la persona cambie de página enseguida.
  fetch("/api/notify/business-created", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ businessId: id }),
    keepalive: true,
  }).catch(() => {})
  emitValueMoment("first_business") // pregunta corta «¿cuántos platos tiene tu menú?» (docs/173)

  const created: Business = { ...business, ownerId: user.id }
  cache.mutateSnapshot(CACHE_KEY, (list) => {
    const next = [...list, created]
    return next
  })
  return created
}

/**
 * Update an existing business
 */
export async function updateBusiness(businessId: string, updates: Partial<Business>): Promise<boolean> {
  const current = getBusinessById(businessId)
  if (!current) return false

  const merged: Business = { ...current, ...updates }
  const supabase = getSupabaseBrowserClient()
  const { id, name, createdAt, ownerId: _ownerId, ...rest } = merged
  const { error } = await supabase.from("businesses").update({ name, data: rest }).eq("id", businessId)
  if (error) {
    console.error("[Businesses] Error actualizando negocio:", error)
    return false
  }

  cache.mutateSnapshot(CACHE_KEY, (list) => {
    const next = list.map((b) => (b.id === businessId ? merged : b))
    return next
  })
  return true
}

/**
 * Delete a business
 */
export async function deleteBusiness(businessId: string): Promise<boolean> {
  const supabase = getSupabaseBrowserClient()
  const { error } = await supabase.from("businesses").delete().eq("id", businessId)
  if (error) {
    console.error("[Businesses] Error eliminando negocio:", error)
    return false
  }

  cache.mutateSnapshot(CACHE_KEY, (list) => {
    const next = list.filter((b) => b.id !== businessId)
    return next
  })
  return true
}

export interface PricingDefaults {
  pricingMethod?: PricingMethod
  targetFoodCostPercent?: number
  // Rubros del método GastroMetrics con que empieza una receta nueva (docs/226,
  // lib/pricing-percentages.ts). Las recetas guardadas conservan los suyos.
  pricingPercentages?: Partial<Record<string, number>>
}

/**
 * "main" (el workspace por defecto) NUNCA existe como fila real en Supabase — guarda
 * el método de costeo por defecto en localStorage, scoped por businessId, igual que
 * antes de esta migración. Es la única pieza de este módulo que sigue en localStorage
 * a propósito: es una preferencia de UI de bajo riesgo, no dato de negocio real, y
 * "main" no tiene dónde más guardarla del lado de Supabase sin inventar una fila falsa.
 */
export function getPricingDefaults(businessId: string): PricingDefaults | null {
  return getFromStorage<PricingDefaults>(STORAGE_KEYS.PRICING_DEFAULTS, businessId)
}

function savePricingDefaults(businessId: string, defaults: PricingDefaults, account: string | null): void {
  if (!account || getAccountStorageScope() !== account) return
  const current = getPricingDefaults(businessId) || {}
  saveToStorage(STORAGE_KEYS.PRICING_DEFAULTS, { ...current, ...defaults }, businessId, account)
}

/**
 * Lee el método de costeo por defecto de un negocio con el fallback correcto: si existe
 * una fila real de Business (creada vía /negocios) con pricingMethod definido, esa manda
 * — así se respeta lo elegido en el asistente de creación de negocio. Si no, cae a la
 * clave dedicada de arriba (cubre "main" y cualquier negocio sin ese campo aún).
 */
export function getEffectivePricingDefaults(businessId: string): PricingDefaults {
  const business = getBusinessById(businessId)
  const local = getPricingDefaults(businessId) || {}
  if (business) {
    // Lo que tiene la fila real manda; la clave local cubre lo que la fila no tenga
    // (p. ej. un miembro del equipo que no puede escribir en el negocio).
    return {
      ...local,
      ...(business.pricingMethod
        ? { pricingMethod: business.pricingMethod, targetFoodCostPercent: business.targetFoodCostPercent }
        : {}),
      ...(business.pricingPercentages ? { pricingPercentages: business.pricingPercentages } : {}),
    }
  }
  return local
}

/**
 * Guarda el método de costeo por defecto de un negocio, sea "main" o uno real. Intenta
 * primero actualizar la fila real del negocio (mantiene todo consistente con lo que ve
 * /negocios); si no existe esa fila, usa la clave dedicada en su lugar.
 */
export async function setEffectivePricingDefaults(businessId: string, defaults: PricingDefaults): Promise<void> {
  const account = getAccountStorageScope()
  const updated = await updateBusiness(businessId, defaults)
  if (!updated) {
    savePricingDefaults(businessId, defaults, account)
  }
}
