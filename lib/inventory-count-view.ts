/** Helpers for the count form only. Never write inventory. */
export type InventoryDraftEntry = {
  quantity: number
  counted?: boolean
  countTouched?: boolean
  calculatedQuantity?: number
  price: number
  taxPercent?: number
  presentation?: string
  bottleWeights?: unknown
}
export type CountDraftRow = InventoryDraftEntry & { id: string }

export function sparseCountEntries(rows: readonly CountDraftRow[], editedIds: ReadonlySet<string>): Record<string, InventoryDraftEntry> {
  const entries: Record<string, InventoryDraftEntry> = Object.create(null)
  for (const row of rows) {
    if (!editedIds.has(row.id)) continue
    const { quantity, counted, countTouched, calculatedQuantity, price, taxPercent, presentation, bottleWeights } = row
    entries[row.id] = { quantity, counted, countTouched, calculatedQuantity, price, taxPercent, presentation, bottleWeights }
  }
  return entries
}

/** Old drafts saved every row, including untouched stock. Do not revive untouched
 * stock while migrating. Purchase price/tax edits before quantity still matter.
 */
export function editedLegacyEntries(
  entries: Record<string, InventoryDraftEntry>,
  rows: readonly CountDraftRow[],
  presentationDrafts: Record<string, string>,
  purchase: boolean,
): Record<string, InventoryDraftEntry> {
  const byId = new Map(rows.map(row => [row.id, row]))
  return Object.fromEntries(Object.entries(entries).filter(([id, entry]) => {
    const row = byId.get(id)
    return !!row && (entry.counted || entry.countTouched || Object.hasOwn(presentationDrafts, id) ||
      (purchase && (entry.price !== row.price || entry.taxPercent !== undefined)))
  }))
}

export function countPage<T>(items: readonly T[], requestedPage: number, pageSize: number) {
  const pages = Math.max(1, Math.ceil(items.length / pageSize))
  const page = Math.max(0, Math.min(requestedPage, pages - 1))
  const start = page * pageSize
  return { page, pages, total: items.length, start: items.length ? start + 1 : 0, end: Math.min(start + pageSize, items.length), items: items.slice(start, start + pageSize) }
}

/** Existing global key is unchanged. Station-entry drafts are independent. */
export function inventoryDraftScope(businessId?: string | null, stationId?: string | null) {
  return stationId ? `@station:${encodeURIComponent(businessId || "main")}:${encodeURIComponent(stationId)}` : businessId || "main"
}
