import { describe, expect, it } from "vitest"
import * as XLSX from "xlsx"
import { cleanNumber, workbookSheets } from "./sheet-matrix"
import { parseIngredientLine } from "./recipe-import/parse-recipe"

function readBack(rows: (string | number | { v: number; z: string })[][]) {
  const ws = XLSX.utils.aoa_to_sheet(rows.map((r) => r.map((c) => (typeof c === "object" ? c.v : c))))
  rows.forEach((r, ri) => r.forEach((c, ci) => typeof c === "object" && (ws[XLSX.utils.encode_cell({ r: ri, c: ci })].z = c.z)))
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, "h")
  const data = XLSX.write(wb, { type: "array", bookType: "xlsx" })
  return workbookSheets(XLSX.read(new Uint8Array(data), { type: "array", cellNF: true }))[0].rows
}

describe("hoja → matriz con valores reales (docs/394)", () => {
  it("un costo con formato de moneda a 2 decimales conserva todos sus decimales", () => {
    expect(readBack([[{ v: 0.0237098380796, z: '"L"#,##0.00' }]])).toEqual([["0.0237098380796"]])
  })
  it("fechas y porcentajes quedan como se ven; el ruido de coma flotante se quita", () => {
    const rows = readBack([[{ v: 45332, z: "dd/mm/yyyy" }, { v: 0.85, z: "0%" }, 0.1 + 0.2]])
    expect(rows[0]).toEqual(["10/02/2024", "85%", "0.3"])
    expect(cleanNumber(1693.0000000001)).toBe("1693")
  })
  it("sin filas vacías", () => {
    expect(readBack([["a"], [""], ["b"]])).toEqual([["a"], ["b"]])
  })
})

describe("costos y unidades de una línea de ficha (docs/394)", () => {
  it("«$0.1936» es 0.1936, no 1936; «₡1.500» sigue siendo 1500", () => {
    expect(parseIngredientLine("Chocolate | 250 g | $0.1936")?.unitCost).toBe(0.1936)
    expect(parseIngredientLine("Harina | 1 kg | $1,234.5678")?.unitCost).toBe(1234.5678)
    expect(parseIngredientLine("Queso | 1 kg | ₡1.500")?.unitCost).toBe(1500)
    expect(parseIngredientLine("Harina | 1 kg | $11.00")?.unitCost).toBe(11)
  })
  it("«un» sola es unidad; en «un poco de» es artículo", () => {
    expect(parseIngredientLine("Huevo | 2 un")).toMatchObject({ quantity: 2, dimension: "count", baseAmount: 2 })
    expect(parseIngredientLine("Huevo | 2 un | $6.5")).toMatchObject({ dimension: "count", unitCost: 6.5 })
    expect(parseIngredientLine("1 un poco de sal")?.unitLabel).not.toBe("un")
  })
})
