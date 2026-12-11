/**
 * Hoja de cálculo → matriz de textos para los importadores (docs/394).
 *
 * Antes se usaba `sheet_to_json(..., { raw: false })`, que devuelve el texto TAL COMO SE VE
 * en Excel: una ficha con formato de moneda a 2 decimales («L0.02») perdía el costo real
 * de la celda (0.0237 el gramo de azúcar): hasta un 20 % de error en el costo de la receta.
 * Aquí los números se toman con su valor real (redondeado a 12 cifras para quitar el ruido
 * de las fórmulas, 0.30000000000000004 → 0.3) y solo las fechas y los porcentajes se dejan
 * como se ven («10/02/2024», «85%»). Las filas vacías se quitan, igual que antes.
 *
 * Solo lee valores: las fórmulas y las macros de un .xlsm nunca se ejecutan.
 */
import * as XLSX from "xlsx"

/** Número de una celda sin el ruido de coma flotante de las fórmulas. */
export function cleanNumber(value: number): string {
  if (!Number.isFinite(value)) return ""
  return String(Number(value.toPrecision(12)))
}

function cellText(cell: XLSX.CellObject | undefined): string {
  if (!cell || cell.v === undefined || cell.v === null) return ""
  if (cell.t === "n") {
    const format = String(cell.z ?? "")
    const shown = String(cell.w ?? "")
    // Fechas (número de serie) y porcentajes: como se ven. El formato llega con
    // `cellNF: true`; sin él, se reconoce por el texto que muestra Excel.
    const dateOrPercent = format
      ? format.includes("%") || XLSX.SSF.is_date(format)
      : shown.includes("%") || /^\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}/.test(shown.trim())
    if (dateOrPercent && shown) return shown
    return cleanNumber(cell.v as number)
  }
  if (cell.t === "d") return cell.w ?? String(cell.v)
  if (cell.t === "b") return cell.v ? "TRUE" : "FALSE"
  if (cell.t === "e") return "" // #N/A, #REF!… no son datos
  return String(cell.w ?? cell.v)
}

/** Matriz de la hoja (primera fila del rango = fila 0), sin filas vacías. */
export function sheetMatrix(sheet: XLSX.WorkSheet | undefined): string[][] {
  if (!sheet || !sheet["!ref"]) return []
  const range = XLSX.utils.decode_range(sheet["!ref"])
  const rows: string[][] = []
  for (let r = range.s.r; r <= range.e.r; r++) {
    const row: string[] = []
    for (let c = range.s.c; c <= range.e.c; c++) row.push(cellText(sheet[XLSX.utils.encode_cell({ r, c })]))
    while (row.length && !row[row.length - 1]) row.pop()
    if (row.some((c) => c.trim())) rows.push(row)
  }
  return rows
}

/** Todas las hojas de un libro ya leído. */
export function workbookSheets(workbook: XLSX.WorkBook): { name: string; rows: string[][] }[] {
  return workbook.SheetNames.map((name) => ({ name, rows: sheetMatrix(workbook.Sheets[name]) }))
}
