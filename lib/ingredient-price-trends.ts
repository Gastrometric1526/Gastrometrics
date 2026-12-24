export interface PriceTrendEntry { ingredientId: string; timestamp: string; oldPrice: number; newPrice: number }
export interface PriceTrend { pct: number; count: number }

/** One linear pass over the already chronologically sorted price history.
 * Same 90-day boundary/first-old/last-new semantics as the row summary. */
export function priceTrends90d(history: readonly PriceTrendEntry[], now = Date.now()): Map<string, PriceTrend> {
  const cutoff = now - 90 * 24 * 60 * 60 * 1000
  const byId = new Map<string, { first: number; last: number; count: number }>()
  for (const entry of history) {
    if (!(new Date(entry.timestamp).getTime() >= cutoff)) continue
    const existing = byId.get(entry.ingredientId)
    if (existing) { existing.last = entry.newPrice; existing.count++ }
    else byId.set(entry.ingredientId, { first: entry.oldPrice, last: entry.newPrice, count: 1 })
  }
  const out = new Map<string, PriceTrend>()
  for (const [id, row] of byId) {
    if (row.first <= 0) continue
    out.set(id, { pct: ((row.last - row.first) / row.first) * 100, count: row.count })
  }
  return out
}
