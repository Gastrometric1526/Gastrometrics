/**
 * Guardado en orden de los pedidos del POS (docs/443). Con la carta siempre a la vista se
 * tocan varios platos en un segundo: antes cada toque salía por su cuenta, chocaba con el
 * anterior y avisaba «Se juntó con otro aparato» sin que hubiera otro aparato.
 *
 * Aquí cada pedido se guarda de a uno. Lo que se toca mientras tanto espera y sale junto, en
 * un solo guardado, sobre la versión que acaba de quedar guardada.
 */

import { mergeOrderEdit } from "@/lib/pos"
import type { PosOrder } from "@/types/pos"

export interface SaveResult {
  saved: PosOrder | null
  merged: boolean
}

/** Falló el guardado: `base` es la última versión guardada y `mine` lo que falta guardar. */
export class OrderSaveError extends Error {
  constructor(
    readonly cause: unknown,
    readonly base: PosOrder | null,
    readonly mine: PosOrder,
  ) {
    super("pos-order-save")
  }
}

export interface OrderSaver {
  /** Guarda; si ya hay un guardado en curso de ese pedido, espera y sale junto con él. */
  save: (base: PosOrder | null, mine: PosOrder) => Promise<SaveResult>
  /** Espera a que no quede nada por guardar de ese pedido. Devuelve la última versión guardada. */
  settle: (id: string) => Promise<SaveResult | null>
}

export function createOrderSaver(write: (base: PosOrder | null, mine: PosOrder) => Promise<SaveResult>): OrderSaver {
  const running = new Map<string, { latest: PosOrder; done: Promise<SaveResult> }>()
  const save = (base: PosOrder | null, mine: PosOrder): Promise<SaveResult> => {
    const job = running.get(mine.id)
    if (job) {
      job.latest = mine
      return job.done
    }
    const entry = { latest: mine } as { latest: PosOrder; done: Promise<SaveResult> }
    entry.done = (async () => {
      let sent = mine
      let from = base
      let merged = false
      try {
        for (;;) {
          const result = await write(from, sent)
          merged = merged || result.merged
          if (!result.saved || entry.latest === sent) return { saved: result.saved, merged }
          // Lo tocado mientras se guardaba, encima de lo que quedó guardado.
          const next = { ...mergeOrderEdit(sent, entry.latest, result.saved), rev: result.saved.rev }
          entry.latest = next
          from = result.saved
          sent = next
        }
      } catch (error) {
        // Para ponerlo en la cola: lo último guardado y lo último que se tocó.
        throw new OrderSaveError(error, from, entry.latest)
      } finally {
        running.delete(mine.id)
      }
    })()
    running.set(mine.id, entry)
    return entry.done
  }
  return { save, settle: async (id) => (running.get(id) ? running.get(id)!.done.catch(() => null) : null) }
}
