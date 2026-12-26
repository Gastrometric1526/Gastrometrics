/**
 * INGREDIENT STORAGE MODULE — migrado a Supabase real (ver docs/52 y el comentario de
 * cabecera de lib/storage/businesses.ts para el patrón general: getIngredients()
 * sigue síncrona vía caché en memoria, useIngredients() es el hook reactivo nuevo para
 * usar en vez de useMemo(() => getIngredients(...)) dentro de componentes, y
 * saveIngredients()/addIngredient()/etc. ahora son async y escriben contra Supabase de
 * verdad — RLS ya filtra por dueño/negocio, ver supabase/migrations/0005_ids_as_text.sql.
 */

import { useSyncExternalStore } from "react"
import type { Ingredient } from "@/types/ingredient"
import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { selectAllById } from "@/lib/supabase/select-all-by-id"
import { createBusinessScopedCache } from "./supabase-cache"
import { teamDelete, teamRead, teamUpsert, usesTeamRoute, type TeamRouteRow } from "./team-data"
import type { Database } from "@/types/database"

type IngredientRow = Database["public"]["Tables"]["ingredients"]["Row"]

const cache = createBusinessScopedCache<Ingredient>()

function rowToIngredient(row: IngredientRow): Ingredient {
  return {
    ...(row.data as Partial<Ingredient>),
    id: row.id,
    name: row.name,
    category: row.category as Ingredient["category"],
    businessId: row.business_id ?? undefined,
  } as Ingredient
}

function toDbBusinessId(businessId?: string | null): string | null {
  return !businessId || businessId === "main" ? null : businessId
}

/**
 * Varias pantallas (dashboard, ingredientes, ficha-técnica) siguen escuchando este
 * evento en vez del hook reactivo nuevo (useIngredients) — se preserva para no
 * romperlas. Antes lo disparaba automáticamente saveToStorage() en lib/storage/core.ts;
 * ahora este módulo ya no pasa por ahí, así que lo dispara él mismo.
 */
function dispatchIngredientsUpdated(businessId?: string | null): void {
  if (typeof window === "undefined") return
  window.dispatchEvent(new CustomEvent("ingredientsUpdated", { detail: { businessId: businessId || "main" } }))
}

async function fetchIngredients(businessId?: string | null): Promise<Ingredient[]> {
  const dbBusinessId = toDbBusinessId(businessId)
  // Invitado sin «Ver costos» (docs/381): por el servidor, sin precios.
  if (dbBusinessId && (await usesTeamRoute(dbBusinessId, true))) return (await teamRead("ingredients", dbBusinessId)).map((r) => rowToIngredient(r as unknown as IngredientRow))
  const supabase = getSupabaseBrowserClient()
  try {
    const rows = await selectAllById<IngredientRow>(() => {
      const query = supabase.from("ingredients").select("*")
      return dbBusinessId === null ? query.is("business_id", null) : query.eq("business_id", dbBusinessId)
    })
    return rows.map(rowToIngredient)
  } catch (error) {
    console.error("[Ingredients] Error cargando ingredientes:", error)
    throw error
  }
}

/** Hook reactivo — usar en vez de getIngredients(businessId) dentro de useMemo. */
export function useIngredients(businessId?: string | null): Ingredient[] {
  return cache.useCached(businessId, () => fetchIngredients(businessId))
}

/**
 * Get all ingredients for a business (síncrono — lee la caché en memoria; [] hasta que
 * la primera carga real resuelva, ver useIngredients()/ensureIngredientsLoaded()).
 */
export function getIngredients(businessId?: string | null): Ingredient[] {
  return cache.getSnapshot(businessId)
}

/** Distingue la lista vacía cargada de una caché aún sin datos o con error. */
export function ingredientsLoaded(businessId?: string | null): boolean { return cache.isLoaded(businessId) }

export function useIngredientsLoaded(businessId?: string | null): boolean {
  return useSyncExternalStore(cache.subscribe, () => cache.isLoaded(businessId), () => false)
}

/** Dispara (o espera) la carga real desde Supabase para este negocio. */
export function ensureIngredientsLoaded(businessId?: string | null): Promise<void> {
  return cache.ensureLoaded(businessId, () => fetchIngredients(businessId))
}

async function persistIngredient(ingredient: Ingredient, businessId?: string | null): Promise<void> {
  const supabase = getSupabaseBrowserClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error("Debes iniciar sesión.")

  const { id, name, category, businessId: _bid, ...rest } = ingredient
  const row = { id, business_id: toDbBusinessId(businessId), owner_id: user.id, name, category, data: rest }
  if (row.business_id && (await usesTeamRoute(row.business_id))) return teamUpsert("ingredients", row.business_id, [row as unknown as TeamRouteRow])
  const { error } = await supabase.from("ingredients").upsert(row)
  if (error) throw error
}

/**
 * Save ingredients for a business — recibe el array completo (patrón ya usado en toda
 * la app: leer, mutar en JS, guardar de vuelta) y lo sincroniza contra Supabase:
 * upsert de lo que sigue existiendo, delete de lo que ya no está en el array nuevo.
 * Actualiza la caché local al instante (optimista) antes de esperar la red.
 */
export async function saveIngredients(ingredients: Ingredient[], businessId?: string | null): Promise<void> {
  const previous = cache.getSnapshot(businessId)
  const nextIds = new Set(ingredients.map((i) => i.id))
  const removedIds = previous.filter((i) => !nextIds.has(i.id)).map((i) => i.id)

  cache.setSnapshot(businessId, ingredients)
  dispatchIngredientsUpdated(businessId)

  const supabase = getSupabaseBrowserClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    console.error("[Ingredients] No hay sesión — no se pudo guardar en Supabase.")
    return
  }

  const dbBusinessId = toDbBusinessId(businessId)
  const rows = ingredients.map((ingredient) => {
    const { id, name, category, businessId: _bid, ...rest } = ingredient
    return { id, business_id: dbBusinessId, owner_id: user.id, name, category, data: rest }
  })

  if (dbBusinessId && (await usesTeamRoute(dbBusinessId))) {
    try {
      if (rows.length > 0) await teamUpsert("ingredients", dbBusinessId, rows as unknown as TeamRouteRow[])
      if (removedIds.length > 0) await teamDelete("ingredients", dbBusinessId, removedIds)
    } catch (error) { await cache.saveFailed(businessId, "ingredients", error); dispatchIngredientsUpdated(businessId) }
    return
  }
  if (rows.length > 0) {
    const { error } = await supabase.from("ingredients").upsert(rows)
    if (error) { await cache.saveFailed(businessId, "ingredients", error); dispatchIngredientsUpdated(businessId) }
  }
  if (removedIds.length > 0) {
    const { error } = await supabase.from("ingredients").delete().in("id", removedIds)
    if (error) { await cache.saveFailed(businessId, "ingredients", error); dispatchIngredientsUpdated(businessId) }
  }
}

/** Confirmed upsert of explicitly changed records only. Never infers deletions from a snapshot. */
export async function saveIngredientRows(ingredients: Ingredient[], businessId?: string | null, expectedUserId?: string): Promise<void> {
  if (!ingredients.length) return
  const supabase = getSupabaseBrowserClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error("Debes iniciar sesión.")
  if (expectedUserId !== undefined && user.id !== expectedUserId) throw new Error("session-changed")
  const bid = toDbBusinessId(businessId)
  const rows = ingredients.map(({ id, name, category, businessId: _bid, ...rest }) => ({
    id, business_id: bid, owner_id: user.id, name, category, data: rest,
  }))
  if (bid && await usesTeamRoute(bid)) await teamUpsert("ingredients", bid, rows as unknown as TeamRouteRow[])
  else {
    const { error } = await supabase.from("ingredients").upsert(rows)
    if (error) throw error
  }
  const latest = await supabase.auth.getUser()
  if (latest.data.user?.id !== user.id) throw new Error("session-changed")
  const changes = new Map(ingredients.map(i => [i.id, i]))
  cache.mutateSnapshot(businessId, list => {
    const currentIds = new Set(list.map(i => i.id))
    return [...list.map(i => changes.get(i.id) ?? i), ...ingredients.filter(i => !currentIds.has(i.id))]
  })
  dispatchIngredientsUpdated(businessId)
}

/**
 * Get a single ingredient by ID
 */
export function getIngredientById(ingredientId: string, businessId?: string | null): Ingredient | null {
  const ingredients = getIngredients(businessId)
  return ingredients.find((i) => i.id === ingredientId) || null
}

/**
 * Add a new ingredient to BASE DE DATOS
 */
export async function addIngredient(ingredient: Ingredient, businessId?: string | null): Promise<Ingredient> {
  const newIngredient: Ingredient = {
    ...ingredient,
    businessId: businessId || "main",
    metadata: {
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      version: 1,
    },
  }

  cache.mutateSnapshot(businessId, (list) => [...list, newIngredient])
  dispatchIngredientsUpdated(businessId)
  await persistIngredient(newIngredient, businessId)
  return newIngredient
}

/**
 * Update an existing ingredient in BASE DE DATOS
 */
export async function updateIngredient(
  ingredientId: string,
  updates: Partial<Ingredient>,
  businessId?: string | null,
): Promise<Ingredient | null> {
  const current = getIngredientById(ingredientId, businessId)
  if (!current) {
    console.error(`[Ingredients] Cannot update - ingredient not found: ${ingredientId}`)
    return null
  }

  const updatedIngredient: Ingredient = {
    ...current,
    ...updates,
    metadata: {
      ...current.metadata,
      updatedAt: new Date().toISOString(),
      version: (current.metadata?.version || 1) + 1,
    },
  }

  cache.mutateSnapshot(businessId, (list) => list.map((i) => (i.id === ingredientId ? updatedIngredient : i)))
  dispatchIngredientsUpdated(businessId)
  await persistIngredient(updatedIngredient, businessId)
  return updatedIngredient
}

/**
 * Varios cambios de una vez (docs/421): la caché cambia una sola vez y la pantalla se pinta una
 * vez, en lugar de una por ingrediente (la revisión de alérgenos parpadeaba al guardar). Después
 * se guarda cada uno en la base, en paralelo.
 */
export async function updateIngredientsBatch(
  changes: { id: string; updates: Partial<Ingredient> }[],
  businessId?: string | null,
): Promise<Ingredient[]> {
  if (!changes.length) return []
  const byId = new Map(changes.map((c) => [c.id, c.updates]))
  const now = new Date().toISOString()
  const updated: Ingredient[] = []
  cache.mutateSnapshot(businessId, (list) =>
    list.map((i) => {
      const patch = byId.get(i.id)
      if (!patch) return i
      const next: Ingredient = { ...i, ...patch, metadata: { ...i.metadata, updatedAt: now, version: (i.metadata?.version || 1) + 1 } }
      updated.push(next)
      return next
    }),
  )
  dispatchIngredientsUpdated(businessId)
  await Promise.all(updated.map((i) => persistIngredient(i, businessId)))
  return updated
}

/**
 * Delete an ingredient from BASE DE DATOS
 */
export async function deleteIngredient(ingredientId: string, businessId?: string | null): Promise<boolean> {
  const current = getIngredientById(ingredientId, businessId)
  if (!current) {
    console.warn(`[Ingredients] Cannot delete - ingredient not found: ${ingredientId}`)
    return false
  }

  cache.mutateSnapshot(businessId, (list) => list.filter((i) => i.id !== ingredientId))
  dispatchIngredientsUpdated(businessId)

  const dbBusinessId = toDbBusinessId(businessId)
  if (dbBusinessId && (await usesTeamRoute(dbBusinessId))) {
    return teamDelete("ingredients", dbBusinessId, [ingredientId]).then(
      () => true,
      async (error) => {
        await cache.saveFailed(businessId, "ingredients", error); dispatchIngredientsUpdated(businessId)
        return false
      },
    )
  }
  const supabase = getSupabaseBrowserClient()
  const { error } = await supabase.from("ingredients").delete().eq("id", ingredientId)
  if (error) {
    await cache.saveFailed(businessId, "ingredients", error); dispatchIngredientsUpdated(businessId)
    return false
  }
  return true
}

/**
 * Borra solo los IDs previamente verificados en la pantalla de Ingredientes.
 * No modifica la caché hasta que la base confirme; devuelve los IDs confirmados
 * para que una operación parcial no se confunda con un éxito completo.
 * La verificación de referencias de receta y este borrado NO forman una transacción.
 */
export async function deleteIngredientsBatch(ingredientIds: readonly string[], businessId?: string | null): Promise<string[]> {
  const available = new Set(getIngredients(businessId).map(i => i.id))
  const ids = [...new Set(ingredientIds)].filter(id => available.has(id))
  if (!ids.length) return []
  const deleted: string[] = []
  const supabase = getSupabaseBrowserClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (!user || authError) return deleted
  const dbBusinessId = toDbBusinessId(businessId)
  const teamRoute = dbBusinessId && await usesTeamRoute(dbBusinessId)
  // Limitar longitud de las consultas IN (los IDs se envían en la URL).
  for (let offset = 0; offset < ids.length; offset += 100) {
    const batch = ids.slice(offset, offset + 100)
    try {
      const current = await supabase.auth.getUser()
      if (current.error || current.data.user?.id !== user.id) break
      if (teamRoute && dbBusinessId) {
        // La ruta valida el negocio de todos los IDs y devuelve error si falla el borrado.
        await teamDelete("ingredients", dbBusinessId, batch)
        deleted.push(...batch)
      } else {
        const scope = supabase.from("ingredients").delete().in("id", batch)
        const query = dbBusinessId === null ? scope.is("business_id", null) : scope.eq("business_id", dbBusinessId)
        const { data, error } = await query.select("id")
        if (error) throw error
        deleted.push(...(data ?? []).map(row => row.id))
      }
    } catch (error) {
      console.error("[Ingredients] Error deleting selected ingredients:", error)
      break
    }
  }
  if (deleted.length) {
    const current = await supabase.auth.getUser()
    if (!current.error && current.data.user?.id === user.id) {
      const removed = new Set(deleted)
      cache.mutateSnapshot(businessId, list => list.filter(ingredient => !removed.has(ingredient.id)))
      dispatchIngredientsUpdated(businessId)
    }
  }
  return deleted
}

/**
 * Find ingredient by recipe ID (for sub-recipes)
 */
export function getIngredientByRecipeId(recipeId: string, businessId?: string | null): Ingredient | null {
  const ingredients = getIngredients(businessId)
  return ingredients.find((i) => i.recipeId === recipeId || i.recipeData?.originalRecipeId === recipeId) || null
}

/**
 * Get all sub-recipe ingredients
 */
export function getSubRecipeIngredients(businessId?: string | null): Ingredient[] {
  const ingredients = getIngredients(businessId)
  return ingredients.filter((i) => i.category === "Sub Receta / produccion (Mise en place)" || i.recipeId)
}

/**
 * Upsert ingredient (add or update)
 */
export async function upsertIngredient(ingredient: Ingredient, businessId?: string | null): Promise<Ingredient> {
  const existing = getIngredientById(ingredient.id, businessId)

  const savedIngredient: Ingredient = {
    ...ingredient,
    businessId: businessId || "main",
    metadata: {
      createdAt: ingredient.metadata?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      version: (ingredient.metadata?.version || 0) + 1,
    },
  }

  cache.mutateSnapshot(businessId, (list) =>
    existing ? list.map((i) => (i.id === ingredient.id ? savedIngredient : i)) : [...list, savedIngredient],
  )
  dispatchIngredientsUpdated(businessId)
  await persistIngredient(savedIngredient, businessId)
  return savedIngredient
}

// Strict fresh read for report exports: a failed load must not appear as an empty report.
export { fetchIngredients as fetchIngredientsForReport }

/** Refresh only this scope after the server commits an atomic replacement. */
export async function refreshIngredientsAfterReplacement(businessId?: string | null): Promise<void> {
  cache.invalidate(businessId)
  await ensureIngredientsLoaded(businessId)
  dispatchIngredientsUpdated(businessId)
}
