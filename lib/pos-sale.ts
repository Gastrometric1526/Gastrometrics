/**
 * Pantalla de venta del POS (docs/443): reglas que no dependen de la pantalla.
 * - Editar una línea que todavía no se mandó a cocina (cantidad, extras, nota y silla).
 * - Qué acción va primero en la cuenta según el momento.
 * - El número del siguiente pedido sin mesa, sin repetir uno abierto.
 * - Un pedido sin mesa ya cobrado que cocina todavía tiene que preparar: queda en un registro
 *   aparte, sin precios, para que nunca se pueda cobrar ni sumar otra vez.
 */

import { toIsoDate } from "@/lib/date-format"
import type { PosOrder, PosOrderExtra, PosOrderItem } from "@/types/pos"

export interface ItemEdit {
  quantity: number
  extras: PosOrderExtra[]
  note: string | null
  seat: number | null
}

/** Cambia una línea anotada. Lo que ya está en cocina no se edita (se anula con su motivo). */
export function updateOrderItem(order: PosOrder, itemId: string, edit: ItemEdit, now = new Date()): PosOrder {
  return {
    ...order,
    items: order.items.map((i) => (i.id === itemId && i.status === "new" ? { ...i, ...edit, quantity: Math.max(1, Math.round(edit.quantity)) } : i)),
    updatedAt: now.toISOString(),
  }
}

export type OrderAction = "send" | "checkout" | null

/**
 * La acción principal de la cuenta. Con mesa: primero cocina y al final cobrar. Sin mesa
 * (mostrador, para llevar) se puede cobrar primero, así que cobrar manda siempre.
 */
export function primaryAction(o: { items: number; pending: number; noTable: boolean; canOrder: boolean; canCharge: boolean }): OrderAction {
  if (o.items === 0) return null
  if (o.canCharge && (o.noTable || !o.canOrder)) return "checkout"
  if (o.pending > 0 && o.canOrder) return "send"
  return o.canCharge ? "checkout" : null
}

/** «Para llevar 4»: uno más que el mayor abierto, para no repetir el número de otro cliente. */
export function nextOrderNumber(orders: Pick<PosOrder, "channel" | "tableId" | "tableLabel">[], channel: PosOrder["channel"]): number {
  const used = orders
    .filter((o) => !o.tableId && o.channel === channel)
    .map((o) => Number(/(\d+)\s*$/.exec(o.tableLabel)?.[1] ?? 0))
  return Math.max(0, ...used) + 1
}

/** Cuántas unidades de cada plato hay anotadas sin mandar, para la marca de la carta. */
export function pendingByDish(items: Pick<PosOrderItem, "sourceType" | "refId" | "status" | "quantity">[]): Map<string, number> {
  const out = new Map<string, number>()
  for (const i of items) {
    if (i.status !== "new") continue
    const key = `${i.sourceType}:${i.refId}`
    out.set(key, (out.get(key) ?? 0) + i.quantity)
  }
  return out
}

/** Ya se cobró y solo falta prepararlo o entregarlo. */
export const isPaidOrder = (o: Pick<PosOrder, "paidAt">): boolean => !!o.paidAt

/**
 * Lo que queda por preparar o entregar de un pedido sin mesa ya cobrado. Con `sendNew`, lo
 * anotado también pasa a cocina. Devuelve null en una mesa (se paga después de comer) o si no
 * falta nada. Sin precios: la venta ya está guardada.
 */
export function paidPrepOrder(order: PosOrder, charged: PosOrderItem[], id: string, sendNew: boolean, now = new Date()): PosOrder | null {
  if (order.tableId) return null
  const at = now.toISOString()
  const items = charged
    .filter((i) => i.status === "sent" || i.status === "ready" || (sendNew && i.status === "new"))
    .map((i) => ({
      ...i,
      unitPrice: 0,
      unitCost: 0,
      extras: i.extras.map((e) => ({ ...e, price: 0 })),
      ...(i.status === "new" ? { status: "sent" as const, sentAt: at } : {}),
    }))
  if (!items.length) return null
  const { rev: _rev, voids: _voids, ...rest } = order
  return { ...rest, id, status: "open", items, paidAt: at, updatedAt: at }
}

/** Pedidos cobrados de otro día que nadie marcó como entregados: se limpian al abrir el POS. */
export function stalePaidOrders(orders: PosOrder[], today: string): PosOrder[] {
  return orders.filter((o) => o.paidAt && toIsoDate(new Date(o.paidAt)) < today)
}

/** Total por plato de lo que cocina tiene pendiente, del que más hay al que menos. */
export function kitchenTotals(orders: Pick<PosOrder, "items">[]): { name: string; quantity: number }[] {
  const out = new Map<string, number>()
  for (const o of orders) for (const i of o.items) if (i.status === "sent") out.set(i.name, (out.get(i.name) ?? 0) + i.quantity)
  return [...out].map(([name, quantity]) => ({ name, quantity })).sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name))
}

/**
 * Las cuentas que van en tarjetas: las que no tienen mesa y las que la tienen pero no se puede
 * tocar en la pantalla (el negocio apagó las mesas o esa mesa ya no está en el plano). Sin esto,
 * una cuenta abierta quedaría sin cómo cobrarse.
 */
export function ordersAsTiles(orders: PosOrder[], withTables: boolean, tableIds: string[]): PosOrder[] {
  return orders.filter((o) => !o.tableId || !withTables || !tableIds.includes(o.tableId))
}
