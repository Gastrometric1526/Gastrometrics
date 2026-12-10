/**
 * ¿Esta importación de ventas del POS repite una anterior? (auditoría, docs/380)
 *
 * Cada importación es un lote nuevo: subir dos veces el mismo archivo, o dos archivos con días en
 * común, sumaba las ventas dos veces en Finanzas, Menu Engineering y el inventario teórico. No se
 * bloquea (puede ser a propósito, p. ej. un archivo por turno): se avisa antes de guardar y la
 * persona decide. Solo cuentan otras importaciones de POS; lo manual y las facturas se suman aparte.
 */

import { localDayOf } from "@/lib/date-format"

export type ImportLike = {
  id: string
  fileName: string
  periodStart: string | null
  periodEnd: string | null
  totalRevenue: number
  source?: "pos_import" | "manual" | "invoice"
}

export type ImportOverlap = { id: string; fileName: string; reason: "same_file" | "period" }

const isPos = (i: ImportLike) => !i.source || i.source === "pos_import"
const sameTotal = (a: number, b: number) => Math.abs(a - b) < 0.005

function days(i: ImportLike): [string, string] | null {
  if (!i.periodStart || !i.periodEnd) return null
  return [localDayOf(i.periodStart), localDayOf(i.periodEnd)]
}

export function findImportOverlaps(existing: ImportLike[], candidate: ImportLike): ImportOverlap[] {
  const mine = days(candidate)
  const out: ImportOverlap[] = []
  for (const old of existing) {
    if (old.id === candidate.id || !isPos(old)) continue
    const theirs = days(old)
    const sameName = old.fileName.trim().toLowerCase() === candidate.fileName.trim().toLowerCase() && candidate.fileName.trim() !== ""
    const samePeriod = !!mine && !!theirs && mine[0] === theirs[0] && mine[1] === theirs[1]
    if (sameName && sameTotal(old.totalRevenue, candidate.totalRevenue) && (samePeriod || (!mine && !theirs))) {
      out.push({ id: old.id, fileName: old.fileName, reason: "same_file" })
    } else if (mine && theirs && mine[0] <= theirs[1] && theirs[0] <= mine[1]) {
      out.push({ id: old.id, fileName: old.fileName, reason: "period" })
    }
  }
  return out
}
