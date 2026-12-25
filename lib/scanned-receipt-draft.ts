/**
 * A scanner or OCR result proposes a receipt; only explicitly selected order-line IDs
 * may change it. This module never writes stock, prices, an order or analytics.
 * Order quantities are measured in the order line's own unit (not the current
 * ingredient presentation), so a later catalog change cannot reinterpret history.
 */
import type { PurchaseOrder, PurchaseReceipt } from "@/types/purchase-order"
import { lineKey } from "@/lib/purchase-receipt"
import { crossesMassVolume, unitFactor } from "@/lib/unit-change"

export type ScannedReceiptLine = {
  /** Stable selected line of the currently displayed purchase order. */
  orderLineKey: string
  /** Explicit catalog link, never inferred from name. */
  ingredientId: string
  quantity: number
  unit: string
  /** Explicitly confirmed cost per source unit, excluding tax; null = leave unchanged. */
  unitCost: number | null
}

export type ReceiptDraftIssue = "stale-line" | "ingredient-mismatch" | "invalid-quantity" | "incompatible-unit" | "invalid-cost" | "conflicting-cost" | "duplicate-order-key"
export type ReceiptDraftResult = { ok: true; lines: PurchaseReceipt["lines"] } | { ok: false; issue: ReceiptDraftIssue; key: string }
const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n)
const roundQuantity = (n: number) => Math.round(n * 1e6) / 1e6

/**
 * Only touched lines change. Other draft lines remain as deliberately entered in
 * the manual receive dialog. Repeated scans of the same line are aggregated;
 * contradictory prices require review rather than averaging an unconfirmed cost.
 */
export function applyScannedReceiptDraft(order: Pick<PurchaseOrder,"items">, current: PurchaseReceipt["lines"], scanned: readonly ScannedReceiptLine[]): ReceiptDraftResult {
  const orderLines = new Map<string, PurchaseOrder["items"][number]>()
  for (const [index, item] of order.items.entries()) {
    const key = lineKey(item,index)
    if (orderLines.has(key)) return {ok:false,issue:"duplicate-order-key",key}
    orderLines.set(key,item)
  }
  const currentLines = new Map<string, PurchaseReceipt["lines"][number]>()
  for (const line of current) {
    if (!orderLines.has(line.key)) return {ok:false,issue:"stale-line",key:line.key}
    if (currentLines.has(line.key)) return {ok:false,issue:"duplicate-order-key",key:line.key}
    currentLines.set(line.key,line)
  }
  const totals = new Map<string,{quantity:number; unitCost:number|null; hasUnknownCost:boolean}>()
  for (const scan of scanned) {
    const key = scan.orderLineKey
    const item = orderLines.get(key)
    if (!item || !currentLines.has(key)) return {ok:false,issue:"stale-line",key}
    if (!item.ingredientId || scan.ingredientId !== item.ingredientId) return {ok:false,issue:"ingredient-mismatch",key}
    if (!finite(scan.quantity) || scan.quantity <= 0 || scan.quantity > 1e9) return {ok:false,issue:"invalid-quantity",key}
    // Existing unitFactor permits density=1 conversions; scanner must not infer that.
    const f = crossesMassVolume(scan.unit,item.unit) ? null : unitFactor(scan.unit,item.unit)
    if (f === null || !finite(f) || f <= 0) return {ok:false,issue:"incompatible-unit",key}
    const amount = scan.quantity * f
    if (!finite(amount) || amount > 1e9 || roundQuantity(amount) <= 0) return {ok:false,issue:"invalid-quantity",key}
    if (scan.unitCost !== null && (!finite(scan.unitCost) || scan.unitCost < 0 || scan.unitCost > 1e9)) return {ok:false,issue:"invalid-cost",key}
    const cost = scan.unitCost === null ? null : scan.unitCost / f
    if (cost !== null && (!finite(cost) || cost > 1e9)) return {ok:false,issue:"invalid-cost",key}
    const prev = totals.get(key) ?? {quantity:0,unitCost:null,hasUnknownCost:false}
    if (cost !== null && prev.unitCost !== null && Math.abs(cost-prev.unitCost) > 1e-8 * Math.max(1,cost,prev.unitCost)) return {ok:false,issue:"conflicting-cost",key}
    const next = prev.quantity + amount
    if (!finite(next) || next > 1e9) return {ok:false,issue:"invalid-quantity",key}
    totals.set(key,{quantity:next,unitCost:cost ?? prev.unitCost,hasUnknownCost:prev.hasUnknownCost || cost===null})
  }
  return {ok:true, lines:current.map(line=>{
    const next=totals.get(line.key)
    // A mix of priced and unpriced scans must not invent a price for the latter.
    return next ? {...line,quantity:roundQuantity(next.quantity),unitCost:next.hasUnknownCost ? line.unitCost : next.unitCost ?? line.unitCost} : {...line}
  })}
}
