/**
 * INVENTORY STORAGE MODULE — migrado a Supabase real (ver docs/52 y el comentario de
 * cabecera de lib/storage/businesses.ts para el patrón general).
 */

import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { selectAllById } from "@/lib/supabase/select-all-by-id"
import { emitValueMoment } from "@/lib/feedback/ask-store"
import { createBusinessScopedCache } from "./supabase-cache"
import { teamRead, teamUpsert, usesTeamRoute, type TeamRouteRow } from "./team-data"
import type { Database } from "@/types/database"
import { applyStockLoss } from "@/lib/stock-losses"
import type { StockLossReason } from "@/types/inventory"
import type { InventoryItem, InventorySnapshot } from "@/types/inventory"
import { getIngredients, updateIngredient } from "./ingredients"
import { computeWeightedAverageCost, pricingAfterReturn } from "@/lib/utils/weighted-average-cost"
import { buildPackageContentLookup, inventoryTotalValue } from "@/lib/inventory-value"
import { stockStatus } from "@/lib/inventory-status"

type InventoryItemRow = Database["public"]["Tables"]["inventory_items"]["Row"]
type InventorySnapshotRow = Database["public"]["Tables"]["inventory_snapshots"]["Row"]

const itemsCache = createBusinessScopedCache<InventoryItem>()
const historyCache = createBusinessScopedCache<InventorySnapshot>()

function toDbBusinessId(businessId?: string | null): string | null {
  return !businessId || businessId === "main" ? null : businessId
}

function rowToItem(row: InventoryItemRow): InventoryItem {
  return { ...(row.data as unknown as InventoryItem), id: row.id }
}

function rowToSnapshot(row: InventorySnapshotRow): InventorySnapshot {
  return { ...(row.data as unknown as InventorySnapshot), id: row.id, date: row.date }
}

async function fetchInventory(businessId?: string | null): Promise<InventoryItem[]> {
  const dbBusinessId = toDbBusinessId(businessId)
  // Invitado sin «Ver costos» (docs/381): por el servidor, sin precios.
  if (dbBusinessId && (await usesTeamRoute(dbBusinessId, true))) return (await teamRead("inventory_items", dbBusinessId)).map((r) => rowToItem(r as unknown as InventoryItemRow))
  const supabase = getSupabaseBrowserClient()
  try {
    const rows = await selectAllById<InventoryItemRow>(() => {
      const query = supabase.from("inventory_items").select("*")
      return dbBusinessId === null ? query.is("business_id", null) : query.eq("business_id", dbBusinessId)
    })
    return rows.map(rowToItem)
  } catch (error) {
    console.error("[Inventory] Error cargando inventario:", error)
    throw error
  }
}

async function fetchHistory(businessId?: string | null): Promise<InventorySnapshot[]> {
  const dbBusinessId = toDbBusinessId(businessId)
  if (dbBusinessId && (await usesTeamRoute(dbBusinessId, true))) {
    const rows = (await teamRead("inventory_snapshots", dbBusinessId)).map((r) => rowToSnapshot(r as unknown as InventorySnapshotRow))
    return rows.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
  }
  const supabase = getSupabaseBrowserClient()
  try {
    const rows = await selectAllById<InventorySnapshotRow>(() => {
      const query = supabase.from("inventory_snapshots").select("*")
      return dbBusinessId === null ? query.is("business_id", null) : query.eq("business_id", dbBusinessId)
    })
    rows.sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0)
    return rows.map(rowToSnapshot)
  } catch (error) {
    console.error("[Inventory] Error cargando historial:", error)
    throw error
  }
}

/** Hook reactivo — usar en vez de getInventory(businessId) dentro de useMemo. */
export function useInventory(businessId?: string | null): InventoryItem[] {
  return itemsCache.useCached(businessId, () => fetchInventory(businessId))
}

/** Hook reactivo para el historial de inventario. */
export function useInventoryHistory(businessId?: string | null): InventorySnapshot[] {
  return historyCache.useCached(businessId, () => fetchHistory(businessId))
}

export function useInventoryLoaded(businessId?: string | null): boolean { return itemsCache.useLoaded(businessId) }
export function useInventoryHistoryLoaded(businessId?: string | null): boolean { return historyCache.useLoaded(businessId) }

export function ensureInventoryLoaded(businessId?: string | null): Promise<void> {
  return itemsCache.ensureLoaded(businessId, () => fetchInventory(businessId))
}

export function ensureInventoryHistoryLoaded(businessId?: string | null): Promise<void> {
  return historyCache.ensureLoaded(businessId, () => fetchHistory(businessId))
}

/**
 * Get all inventory items for a business (síncrono — lee la caché en memoria).
 */
export function getInventory(businessId?: string | null): InventoryItem[] {
  return itemsCache.getSnapshot(businessId)
}

/**
 * Save inventory items — recibe el array completo, sincroniza contra Supabase
 * (upsert + delete de lo removido), y actualiza la caché al instante.
 */
export async function saveInventory(items: InventoryItem[], businessId?: string | null): Promise<void> {
  const previous = itemsCache.getSnapshot(businessId)
  const nextIds = new Set(items.map((i) => i.id))
  const removedIds = previous.filter((i) => !nextIds.has(i.id)).map((i) => i.id)

  itemsCache.setSnapshot(businessId, items)

  const supabase = getSupabaseBrowserClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    console.error("[Inventory] No hay sesión — no se pudo guardar en Supabase.")
    return
  }

  const dbBusinessId = toDbBusinessId(businessId)
  const rows = items.map((item) => ({
    id: item.id,
    business_id: dbBusinessId,
    owner_id: user.id,
    data: item as unknown as Record<string, unknown>,
  }))

  if (rows.length > 0) {
    const { error } = await supabase.from("inventory_items").upsert(rows)
    if (error) await itemsCache.saveFailed(businessId, "inventory", error)
  }
  if (removedIds.length > 0) {
    const { error } = await supabase.from("inventory_items").delete().in("id", removedIds)
    if (error) await itemsCache.saveFailed(businessId, "inventory", error)
  }
  console.log(`[Storage] Saved ${items.length} inventory items`)
}

/** Confirm only explicitly changed stock rows; never delete from a stale list. */
export async function saveInventoryRows(items: InventoryItem[], businessId?: string | null, expectedUserId?: string): Promise<void> {
  if (!items.length) return
  const supabase = getSupabaseBrowserClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error("Debes iniciar sesión.")
  if (expectedUserId !== undefined && user.id !== expectedUserId) throw new Error("session-changed")
  const bid = toDbBusinessId(businessId)
  const rows = items.map(item => ({ id: item.id, business_id: bid, owner_id: user.id, data: item as unknown as Record<string, unknown> }))
  if (bid && await usesTeamRoute(bid)) await teamUpsert("inventory_items", bid, rows as unknown as TeamRouteRow[])
  else {
    const { error } = await supabase.from("inventory_items").upsert(rows)
    if (error) throw error
  }
  const latest = await supabase.auth.getUser()
  if (latest.data.user?.id !== user.id) throw new Error("session-changed")
  const changes = new Map(items.map(item => [item.id, item]))
  itemsCache.mutateSnapshot(businessId, list => {
    const ids = new Set(list.map(item => item.id))
    return [...list.map(item => changes.get(item.id) ?? item), ...items.filter(item => !ids.has(item.id))]
  })
}

/**
 * Add a new inventory item
 */
export async function addInventoryItem(item: InventoryItem, businessId?: string | null): Promise<InventoryItem> {
  itemsCache.mutateSnapshot(businessId, (list) => [...list, item])

  const supabase = getSupabaseBrowserClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error("Debes iniciar sesión.")

  const { error } = await supabase
    .from("inventory_items")
    .insert({
      id: item.id,
      business_id: toDbBusinessId(businessId),
      owner_id: user.id,
      data: item as unknown as Record<string, unknown>,
    })
  if (error) throw error
  return item
}

/**
 * Update an inventory item
 */
export async function updateInventoryItem(
  id: string,
  updates: Partial<InventoryItem>,
  businessId?: string | null,
): Promise<InventoryItem | null> {
  const inventory = getInventory(businessId)
  const current = inventory.find((item) => item.id === id)
  if (!current) return null

  const updated: InventoryItem = { ...current, ...updates, lastUpdated: new Date().toISOString() }
  itemsCache.mutateSnapshot(businessId, (list) => list.map((item) => (item.id === id ? updated : item)))

  const supabase = getSupabaseBrowserClient()
  const { error } = await supabase
    .from("inventory_items")
    .update({ data: updated as unknown as Record<string, unknown> })
    .eq("id", id)
  if (error) {
    await itemsCache.saveFailed(businessId, "inventory", error)
    return null
  }
  return updated
}

/**
 * Registra una pérdida (docs/283): derrame, botella rota, cortesía fuera del POS, vencido…
 * Resta del stock contado y queda en el producto hasta el próximo conteo. Devuelve el
 * producto actualizado, o null si la cantidad no vale o no se pudo guardar.
 */
export async function recordStockLoss(
  id: string,
  input: { quantity: number; reason: StockLossReason; note?: string; by?: string },
  businessId?: string | null,
): Promise<InventoryItem | null> {
  const current = getInventory(businessId).find((item) => item.id === id)
  if (!current) return null
  const patch = applyStockLoss(current, input)
  if (!patch) return null
  return updateInventoryItem(id, patch, businessId)
}

/**
 * Delete an inventory item
 */
export async function deleteInventoryItem(id: string, businessId?: string | null): Promise<boolean> {
  const inventory = getInventory(businessId)
  if (!inventory.some((item) => item.id === id)) return false

  itemsCache.mutateSnapshot(businessId, (list) => list.filter((item) => item.id !== id))

  const supabase = getSupabaseBrowserClient()
  const { error } = await supabase.from("inventory_items").delete().eq("id", id)
  if (error) {
    await itemsCache.saveFailed(businessId, "inventory", error)
    return false
  }
  return true
}

/**
 * Get inventory history (snapshots) — síncrono, lee la caché en memoria.
 */
export function getInventoryHistory(businessId?: string | null): InventorySnapshot[] {
  return historyCache.getSnapshot(businessId)
}

/**
 * Save inventory history — reemplaza el historial completo (poco común, usualmente se
 * usa addInventorySnapshot para agregar uno nuevo).
 */
export async function saveInventoryHistory(history: InventorySnapshot[], businessId?: string | null): Promise<void> {
  const previous = historyCache.getSnapshot(businessId)
  const nextIds = new Set(history.map((h) => h.id))
  const removedIds = previous.filter((h) => !nextIds.has(h.id)).map((h) => h.id)

  historyCache.setSnapshot(businessId, history)

  const supabase = getSupabaseBrowserClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    console.error("[Inventory] No hay sesión — no se pudo guardar el historial.")
    return
  }

  const dbBusinessId = toDbBusinessId(businessId)
  const rows = history.map((snapshot) => {
    const { id, date, ...rest } = snapshot
    return { id, business_id: dbBusinessId, owner_id: user.id, date, data: rest }
  })

  if (rows.length > 0) {
    const { error } = await supabase.from("inventory_snapshots").upsert(rows)
    if (error) await historyCache.saveFailed(businessId, "inventory_history", error)
  }
  if (removedIds.length > 0) {
    const { error } = await supabase.from("inventory_snapshots").delete().in("id", removedIds)
    if (error) await historyCache.saveFailed(businessId, "inventory_history", error)
  }
  console.log(`[Storage] Saved ${history.length} inventory snapshots`)
}

/**
 * Add a new inventory snapshot to history
 */
export async function addInventorySnapshot(snapshot: InventorySnapshot, businessId?: string | null): Promise<void> {
  historyCache.mutateSnapshot(businessId, (list) => [snapshot, ...list])

  const supabase = getSupabaseBrowserClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    console.error("[Inventory] No hay sesión — no se pudo guardar el snapshot.")
    return
  }

  const { id, date, ...rest } = snapshot
  const { error } = await supabase
    .from("inventory_snapshots")
    .insert({ id, business_id: toDbBusinessId(businessId), owner_id: user.id, date, data: rest })
  if (error) await historyCache.saveFailed(businessId, "inventory_history", error)
  else emitValueMoment("first_inventory_count") // pregunta corta «¿cada cuánto cuentas tu inventario?» (docs/230)
}

/** Save a single immutable count and wait for confirmation before announcing success. */
export async function saveInventorySnapshotConfirmed(snapshot: InventorySnapshot, businessId?: string | null, expectedUserId?: string): Promise<void> {
  const supabase = getSupabaseBrowserClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error("Debes iniciar sesión.")
  if (expectedUserId !== undefined && user.id !== expectedUserId) throw new Error("session-changed")
  const { id, date, ...rest } = snapshot
  const bid = toDbBusinessId(businessId)
  const row = { id, business_id: bid, owner_id: user.id, date, data: rest }
  if (bid && await usesTeamRoute(bid)) await teamUpsert("inventory_snapshots", bid, [row as unknown as TeamRouteRow])
  else {
    const { error } = await supabase.from("inventory_snapshots").insert(row)
    if (error) throw error
  }
  const latest = await supabase.auth.getUser()
  if (latest.data.user?.id !== user.id) throw new Error("session-changed")
  historyCache.mutateSnapshot(businessId, list => [snapshot, ...list.filter(r => r.id !== id)])
  emitValueMoment("first_inventory_count")
}

/**
 * Get inventory statistics
 */
export function getInventoryStats(businessId?: string | null): {
  totalItems: number
  criticalItems: number
  lowItems: number
  totalValue: number
} {
  const inventory = getInventory(businessId)

  return {
    totalItems: inventory.length,
    criticalItems: inventory.filter((item) => item.status === "critical").length,
    lowItems: inventory.filter((item) => item.status === "low").length,
    // Precio del envase ÷ su contenido, no stock × precio (lib/inventory-value.ts, docs/136).
    totalValue: inventoryTotalValue(inventory, buildPackageContentLookup(getIngredients(businessId))),
  }
}

/**
 * Update inventory status based on stock levels
 */
export function updateInventoryStatus(items: InventoryItem[]): InventoryItem[] {
  return items.map((item) => {
    return { ...item, status: stockStatus(item.currentStock, item.minStock) }
  })
}

/**
 * Suma stock real a los ítems de inventario que coincidan por nombre con cada línea de
 * una orden de compra al marcarla como "recibida" (ver components/purchase-order-page.tsx,
 * docs/119) — antes, marcar una orden como recibida no tocaba el inventario en absoluto,
 * dos módulos que deberían estar conectados quedaban aislados. Mismo criterio de
 * coincidencia por nombre exacto que ya usa app/inventario/page.tsx para vincular
 * inventario con el catálogo de ingredientes (no hay un id de ingrediente confiable
 * persistido en la orden — ver comentario en purchase-order-page.tsx).
 */
export async function receivePurchaseOrderIntoInventory(
  items: { ingredientId?: string; name: string; quantity: number; unitCost?: number }[],
  businessId?: string | null,
): Promise<{ matchedCount: number; unmatchedNames: string[] }> {
  const inventory = getInventory(businessId)
  const norm = (s: string) => s.trim().toLowerCase()

  // Se empareja primero por id de ingrediente (docs/190) y si no, por nombre sin
  // distinguir mayúsculas ni espacios. Suma cantidades si la orden repite el ingrediente.
  const totals = new Map<string, { item: InventoryItem | undefined; name: string; quantity: number; cost: number; costedQuantity: number }>()
  for (const line of items) {
    if (!line.name || !line.quantity) continue
    const item =
      (line.ingredientId ? inventory.find((inv) => inv.id === line.ingredientId) : undefined) ??
      inventory.find((inv) => norm(inv.name) === norm(line.name))
    const key = item ? `id:${item.id}` : `name:${norm(line.name)}`
    const prev = totals.get(key)
    const costed = line.unitCost && line.unitCost > 0 ? line.quantity : 0
    totals.set(key, {
      item,
      name: line.name,
      quantity: (prev?.quantity || 0) + line.quantity,
      cost: (prev?.cost || 0) + costed * (line.unitCost || 0),
      costedQuantity: (prev?.costedQuantity || 0) + costed,
    })
  }

  let matchedCount = 0
  const unmatchedNames: string[] = []

  for (const { item: match, name, quantity, cost, costedQuantity } of totals.values()) {
    if (!match) {
      unmatchedNames.push(name)
      continue
    }
    const newStock = (match.currentStock ?? 0) + quantity
    // Mismos umbrales que updateInventoryStatus() de arriba — se recalcula acá porque
    // status es un campo guardado, no derivado al leer.
    const newStatus: InventoryItem["status"] =
      stockStatus(newStock, match.minStock)
    const receipts = [...(match.stockReceipts ?? []), { quantity, at: new Date().toISOString() }]
    await updateInventoryItem(match.id, { currentStock: newStock, status: newStatus, stockReceipts: receipts }, businessId)
    // docs/313: recibir una orden también es una compra. Antes solo «Nueva compra» movía el
    // costo promedio ponderado y nadie guardaba el último precio de compra.
    if (costedQuantity > 0) await recordPurchaseCost(match.id, match.currentStock ?? 0, newStock, cost / costedQuantity, businessId)
    matchedCount++
  }

  return { matchedCount, unmatchedNames }
}

/**
 * Devolución al proveedor (docs/322): resta del stock lo devuelto y lo deja anotado como una
 * entrada negativa (`kind: "return"`), para que el stock teórico y la diferencia del próximo
 * conteo no la tomen como faltante. No mueve el costo promedio ni el último precio de compra.
 */
export async function returnToSupplierFromInventory(
  items: { ingredientId?: string; name: string; quantity: number; unitCost?: number }[],
  businessId?: string | null,
): Promise<{ matchedCount: number; unmatchedNames: string[] }> {
  const inventory = getInventory(businessId)
  const norm = (s: string) => s.trim().toLowerCase()
  let matchedCount = 0
  const unmatchedNames: string[] = []
  const at = new Date().toISOString()
  for (const line of items) {
    if (!line.name || !(line.quantity > 0)) continue
    const match =
      (line.ingredientId ? inventory.find((inv) => inv.id === line.ingredientId) : undefined) ??
      inventory.find((inv) => norm(inv.name) === norm(line.name))
    if (!match) {
      unmatchedNames.push(line.name)
      continue
    }
    const newStock = Math.max(0, (match.currentStock ?? 0) - line.quantity)
    const receipts = [...(match.stockReceipts ?? []), { quantity: -line.quantity, at, kind: "return" as const }]
    await updateInventoryItem(match.id, { currentStock: newStock, status: stockStatus(newStock, match.minStock), stockReceipts: receipts }, businessId)
    // El costo promedio y el último precio sin lo devuelto (auditoría, docs/380).
    const ingredient = line.unitCost ? getIngredients(businessId).find((i) => i.id === match.id) : undefined
    if (ingredient?.pricing && line.unitCost) {
      const pricing = pricingAfterReturn(ingredient.pricing, { stockBefore: match.currentStock ?? 0, returned: line.quantity, unitCost: line.unitCost })
      if (pricing.weightedAverageCost !== ingredient.pricing.weightedAverageCost || pricing.lastPurchasePrice !== ingredient.pricing.lastPurchasePrice) {
        await updateIngredient(match.id, { pricing }, businessId)
      }
    }
    matchedCount++
  }
  return { matchedCount, unmatchedNames }
}

/**
 * Anota una compra en el ingrediente (docs/313): costo promedio ponderado móvil (la misma
 * función que «Nueva compra», lib/utils/weighted-average-cost.ts) y último precio de compra
 * por unidad. No toca el precio vigente (pricePerUnit) ni recalcula recetas.
 */
export async function recordPurchaseCost(
  ingredientId: string,
  previousStock: number,
  newStock: number,
  unitCost: number,
  businessId?: string | null,
): Promise<void> {
  const ingredient = getIngredients(businessId).find((i) => i.id === ingredientId)
  if (!ingredient?.pricing || !(unitCost > 0)) return
  const result = computeWeightedAverageCost({
    previousStock,
    newStock,
    purchasePrice: unitCost,
    netContent: 1,
    previousWeightedAverageCost: ingredient.pricing.weightedAverageCost,
    previousWeightedAverageQuantity: ingredient.pricing.weightedAverageQuantity || 0,
  })
  await updateIngredient(
    ingredientId,
    {
      pricing: {
        ...ingredient.pricing,
        weightedAverageCost: result.weightedAverageCost,
        weightedAverageQuantity: result.weightedAverageQuantity,
        lastPurchasePrice: unitCost,
        lastPurchaseAt: new Date().toISOString(),
        previousPurchasePrice: ingredient.pricing.lastPurchasePrice,
      },
    },
    businessId,
  )
}

// Strict fresh read for report exports: a failed load must not appear as an empty report.
export { fetchInventory as fetchInventoryForReport, fetchHistory as fetchHistoryForReport }

/** Refresh this workspace from server after an atomic receipt; never replay the write. */
export async function refreshInventoryAfterReceipt(businessId?: string|null):Promise<void>{
  itemsCache.invalidate(businessId)
  await ensureInventoryLoaded(businessId)
}
