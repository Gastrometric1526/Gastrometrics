/** A CSV intended for spreadsheets. Numeric values remain numeric; strings that
 * can be interpreted as formulas when opened are escaped, including after
 * leading whitespace/control characters. Quote delimiter, quotes and line breaks. */
export function spreadsheetSafeText(text: string): string {
  return /^[\s\u0000-\u001f]*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text
}

const csvCell = (value: unknown): string => {
  if (value === null || value === undefined) return ""
  const text = typeof value === "object" ? JSON.stringify(value) : String(value)
  const safe = typeof value === "string" ? spreadsheetSafeText(text) : text
  return /[",\n\r]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe
}

/** BOM for spreadsheet readers. Collect columns across all rows without
 * flattening nested objects or letting user-supplied values alter column layout. */
export function rowsToCsv(rows: readonly Record<string, unknown>[]): string {
  const ordered = new Set<string>()
  for (const row of rows) for (const key of Object.keys(row)) ordered.add(key)
  const columns = [...ordered]
  return "\ufeff" + [columns.map(csvCell).join(","), ...rows.map(row => columns.map(column => csvCell(row[column])).join(","))].join("\r\n")
}
