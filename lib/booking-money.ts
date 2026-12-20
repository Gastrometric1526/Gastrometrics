/**
 * Dinero de los encargos según los registros de cada día (docs/445). Puro: sale solo de
 * `sales_imports`, así que Reportes no necesita leer los encargos.
 */
import { periodBoundDay } from "@/lib/date-format"
import type { SalesImport } from "@/types/sales-import"

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

export interface BookingMoney {
  /** Anticipos recibidos. */
  received: number
  refunded: number
  /** Anticipos que ya son venta (se entregó el encargo). */
  applied: number
  /** Anticipos de encargos sin entregar: dinero del cliente, todavía no es venta. */
  held: number
  /** Entregado sin cobrar. */
  credit: number
  /** Cobrado después de la entrega. */
  collected: number
  receivable: number
}

/** `held` y `receivable` son saldos: con un período, cuentan todo lo anterior a su fin. */
export function bookingMoney(imports: SalesImport[], opts: { from?: string; to?: string } = {}): BookingMoney {
  const flow = { received: 0, refunded: 0, applied: 0, credit: 0, collected: 0 }
  const all = { ...flow }
  const add = (key: keyof typeof flow, n: number, inRange: boolean) => {
    all[key] += n
    if (inRange) flow[key] += n
  }
  for (const imp of imports) {
    if (imp.source !== "manual") continue
    const day = periodBoundDay(imp.periodStart || imp.importedAt)
    if (opts.to && day > periodBoundDay(opts.to)) continue
    const inRange = !opts.from || day >= periodBoundDay(opts.from)
    for (const m of imp.money ?? []) {
      if (m.kind === "deposit") add("received", m.amount, inRange)
      else if (m.kind === "refund") add("refunded", -m.amount, inRange)
      else add("collected", m.amount, inRange)
    }
    for (const p of (imp.tickets ?? []).flatMap((t) => t.payments ?? [])) {
      if (p.deposit) add("applied", p.amount, inRange)
      else if (p.method === "credit") add("credit", p.amount, inRange)
    }
  }
  return {
    received: round2(flow.received),
    refunded: round2(flow.refunded),
    applied: round2(flow.applied),
    credit: round2(flow.credit),
    collected: round2(flow.collected),
    held: round2(all.received - all.refunded - all.applied),
    receivable: round2(all.credit - all.collected),
  }
}
