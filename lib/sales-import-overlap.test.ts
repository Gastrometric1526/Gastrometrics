import { describe, expect, it } from "vitest"
import { findImportOverlaps } from "./sales-import-overlap"

const imp = (o: Partial<{ id: string; fileName: string; periodStart: string | null; periodEnd: string | null; source: "pos_import" | "manual" | "invoice"; totalRevenue: number }>) => ({
  id: "x", fileName: "ventas.csv", periodStart: null, periodEnd: null, totalRevenue: 100, ...o,
})

// Auditoría (docs/380): importar el mismo archivo o el mismo período dos veces duplicaba las ventas.
describe("importación de ventas que se cruza con una anterior", () => {
  it("el mismo archivo con el mismo total se marca como repetido", () => {
    const r = findImportOverlaps([imp({ id: "a" })], imp({ id: "b" }))
    expect(r.map((o) => [o.id, o.reason])).toEqual([["a", "same_file"]])
  })

  it("otro archivo con días en común se marca como período cruzado", () => {
    const old = imp({ id: "a", fileName: "nov.csv", periodStart: "2026-11-01T06:00:00.000Z", periodEnd: "2026-11-30T06:00:00.000Z" })
    const next = imp({ id: "b", fileName: "nov-15.csv", periodStart: "2026-11-15T06:00:00.000Z", periodEnd: "2026-12-05T06:00:00.000Z" })
    expect(findImportOverlaps([old], next).map((o) => o.reason)).toEqual(["period"])
  })

  it("períodos seguidos sin días en común no avisan", () => {
    const old = imp({ id: "a", fileName: "nov.csv", periodStart: "2026-11-01T06:00:00.000Z", periodEnd: "2026-11-30T06:00:00.000Z" })
    const next = imp({ id: "b", fileName: "dic.csv", periodStart: "2026-12-01T06:00:00.000Z", periodEnd: "2026-12-31T06:00:00.000Z" })
    expect(findImportOverlaps([old], next)).toEqual([])
  })

  it("los registros manuales y las facturas no cuentan (se suman aparte)", () => {
    const manual = imp({ id: "a", source: "manual", periodStart: "2026-11-10T06:00:00.000Z", periodEnd: "2026-11-10T06:00:00.000Z" })
    const next = imp({ id: "b", fileName: "otro.csv", periodStart: "2026-11-01T06:00:00.000Z", periodEnd: "2026-11-30T06:00:00.000Z" })
    expect(findImportOverlaps([manual], next)).toEqual([])
  })

  it("mismo nombre de archivo pero otro total y sin fechas: no se puede saber, no avisa", () => {
    expect(findImportOverlaps([imp({ id: "a", totalRevenue: 50 })], imp({ id: "b" }))).toEqual([])
  })
})
