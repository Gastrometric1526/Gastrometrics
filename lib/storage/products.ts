/**
 * Productos sin receta (docs/438) en la tabla `products` (migración 0051). Mientras la migración
 * no se haya corrido, la app sigue como siempre: lista vacía y `productsAvailable` en false.
 */

import { useMemo } from "react"
import type { Product } from "@/types/product"
import type { Recipe } from "@/types/recipe"
import { withProducts } from "@/lib/products"
import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { selectAllById } from "@/lib/supabase/select-all-by-id"
import { isMissingTable } from "@/lib/supabase/missing-table"
import { createBusinessScopedCache } from "./supabase-cache"
import { teamRead, usesTeamRoute } from "./team-data"
import { ensureIngredientsLoaded, getIngredients, useIngredients } from "./ingredients"
import { ensureRecipesLoaded, getRecipes, useRecipes } from "./recipes"

const cache = createBusinessScopedCache<Product>()
let available = true

const toDb = (businessId?: string | null) => (!businessId || businessId === "main" ? null : businessId)
// La tabla entra en los tipos generados cuando se regeneren; hasta entonces, sin tipo.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = () => (getSupabaseBrowserClient() as any).from("products")

const toProduct = (row: { id: string; business_id: string | null; name?: unknown; data: Record<string, unknown> }): Product =>
  ({ ...row.data, id: row.id, name: String(row.name ?? row.data.name ?? ""), businessId: row.business_id ?? "main" }) as unknown as Product

async function fetchProducts(businessId?: string | null): Promise<Product[]> {
  const db = toDb(businessId)
  if (db && (await usesTeamRoute(db, true))) return (await teamRead("products", db)).map(toProduct)
  try {
    const rows = await selectAllById<Parameters<typeof toProduct>[0]>(() => {
      const query = table().select("*")
      return db === null ? query.is("business_id", null) : query.eq("business_id", db)
    })
    available = true
    return rows.map(toProduct)
  } catch (error) {
    if (isMissingTable(error)) {
      available = false
      return []
    }
    throw error
  }
}

/** ¿Ya existe la tabla? Falso hasta que se corra la migración 0051. */
export const productsAvailable = () => available
export const getProducts = (businessId?: string | null): Product[] => cache.getSnapshot(businessId)
export const useProducts = (businessId?: string | null): Product[] => cache.useCached(businessId, () => fetchProducts(businessId))
export const useProductsLoaded = (businessId?: string | null): boolean => cache.useLoaded(businessId)
export const ensureProductsLoaded = (businessId?: string | null): Promise<void> => cache.ensureLoaded(businessId, () => fetchProducts(businessId))

export async function saveProduct(product: Product, businessId?: string | null): Promise<void> {
  const { data } = await getSupabaseBrowserClient().auth.getUser()
  if (!data.user) throw new Error("no-session")
  const { id, businessId: _b, name, ...rest } = product
  const { error } = await table().upsert({ id, business_id: toDb(businessId), owner_id: data.user.id, name, updated_at: new Date().toISOString(), data: rest })
  if (error) throw error
  cache.mutateSnapshot(businessId, (list) => [...list.filter((p) => p.id !== id), product])
}

export async function deleteProduct(id: string, businessId?: string | null): Promise<void> {
  const { error } = await table().delete().eq("id", id)
  if (error) throw error
  cache.mutateSnapshot(businessId, (list) => list.filter((p) => p.id !== id))
}

// ─── Todo lo que se vende: recetas + productos ───────────────────────────────

/** Recetas y productos, para vender y para leer ventas (nunca para editar recetas). */
export const getSellableRecipes = (businessId?: string | null): Recipe[] => withProducts(getRecipes(businessId), getProducts(businessId), getIngredients(businessId))

export async function ensureSellablesLoaded(businessId?: string | null): Promise<void> {
  await Promise.all([ensureRecipesLoaded(businessId), ensureIngredientsLoaded(businessId), ensureProductsLoaded(businessId).catch(() => {})])
}

export function useSellableRecipes(businessId?: string | null): Recipe[] {
  const recipes = useRecipes(businessId)
  const products = useProducts(businessId)
  const ingredients = useIngredients(businessId)
  return useMemo(() => withProducts(recipes, products, ingredients), [recipes, products, ingredients])
}

// Strict fresh read for report exports: a failed load must not appear as an empty report.
export { fetchProducts as fetchProductsForReport }
