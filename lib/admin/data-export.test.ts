import fs from "fs"
import path from "path"
import { describe, expect, it } from "vitest"
import {
  EXPORT_SOURCES,
  EXCLUDED_EXPORT_TABLES,
  SAFE_EXPORT_COLUMNS,
  EXPORT_TABLES,
  exportReadme,
  isIncomplete,
  pick,
  rowsThatFit,
  rowsToCsv,
  withoutHiddenColumns,
} from "./data-export"

describe("exportación completa de /admin", () => {
  it("incluye todas las tablas de las migraciones", () => {
    const dir = path.join(process.cwd(), "supabase/migrations")
    const sql = fs
      .readdirSync(dir)
      .map((file) => fs.readFileSync(path.join(dir, file), "utf8"))
      .join("\n")
    const tables = new Set([...sql.matchAll(/create table (?:if not exists )?(?:public\.)?([a-z_]+)/gi)].map((m) => m[1]))
    const exported = new Set(EXPORT_TABLES.map((t) => t.name))
    const excluded = new Set(Object.keys(EXCLUDED_EXPORT_TABLES))
    expect([...tables].filter((t) => !exported.has(t) && !excluded.has(t))).toEqual([])
    expect([...excluded].filter(t=>exported.has(t)||!tables.has(t))).toEqual([])
    for (const reason of Object.values(EXCLUDED_EXPORT_TABLES)) expect(reason.length).toBeGreaterThan(10)
  })

  it("no repite fuentes", () => {
    expect(new Set(EXPORT_SOURCES).size).toBe(EXPORT_SOURCES.length)
  })

  it("quita el token de las invitaciones", () => {
    const rows = withoutHiddenColumns("business_invites", [{ token: "secreto", business_id: "b1" }])
    expect(rows).toEqual([{ business_id: "b1" }])
    expect(withoutHiddenColumns("recipes", [{ token: "dato" }])).toEqual([{ token: "dato" }])
  })

  it("includes new operational tables with stable order and excludes security records",()=>{
    for(const name of ["inventory_count_sheets","live_service_cards"]) expect(EXPORT_TABLES.find(t=>t.name===name)?.order).toEqual(["id"])
    for(const source of Object.keys(EXCLUDED_EXPORT_TABLES)){expect(EXPORT_SOURCES).not.toContain(source);expect(withoutHiddenColumns(source,[{payload:"secret"}])).toEqual([])}
  })
  it("strips sync epochs, attempt and reservation tokens even when accidental extra columns are returned",()=>{
    expect(withoutHiddenColumns("pos_data",[{id:"o",sync_epoch:"secret",sync_attempt_id:"secret"}])).toEqual([{id:"o"}])
    expect(withoutHiddenColumns("url_import_reservations",[{id:"secret",claim_token:"secret",request_fingerprint:"secret",cached_result:{secret:true},status:"committed"}])).toEqual([{status:"committed"}])
    for(const token of ["sync_epoch","sync_attempt_id"]) expect(SAFE_EXPORT_COLUMNS.pos_data).not.toContain(token)
    for(const token of ["claim_token","request_fingerprint","cached_result"]) expect(SAFE_EXPORT_COLUMNS.url_import_reservations).not.toContain(token)
  })
  it("copia solo los campos pedidos", () => {
    expect(pick({ id: "1", password: "x" }, ["id", "email"])).toEqual({ id: "1" })
  })

  it("recorta la página por peso, sin dejarla vacía", () => {
    const rows = [{ a: "x".repeat(50) }, { a: "x".repeat(50) }, { a: "x".repeat(50) }]
    expect(rowsThatFit(rows, 10_000)).toBe(3)
    expect(rowsThatFit(rows, 130)).toBe(2)
    expect(rowsThatFit(rows, 5)).toBe(1)
  })

  it("el CSV junta todas las columnas y guarda los objetos como JSON", () => {
    const csv = rowsToCsv([{ a: 1 }, { b: { c: 2 } }, { a: 'di "hola", ya' }])
    expect(csv).toBe('﻿a,b\r\n1,\r\n,"{""c"":2}"\r\n"di ""hola"", ya",')
  })

  it("el CSV desactiva fórmulas en textos, no en números", () => {
    expect(rowsToCsv([{ a: "=1+1", b: -5 }])).toBe("﻿a,b\r\n'=1+1,-5")
  })

  it("marca lo incompleto en el LEEME", () => {
    const ok = { source: "recipes", rows: 3, total: 3, error: null }
    const short = { source: "menus", rows: 1, total: 2, error: null }
    const failed = { source: "stripe_invoices", rows: 0, total: null, error: "HTTP 500" }
    expect(isIncomplete(ok)).toBe(false)
    expect(isIncomplete(short)).toBe(true)
    expect(exportReadme([ok], "06/11/2026")).toContain("Estado: completa")
    const text = exportReadme([ok, short, failed], "06/11/2026")
    expect(text).toContain("Estado: INCOMPLETA. Revisa 2 fuente(s)")
    for(const source of Object.keys(EXCLUDED_EXPORT_TABLES)) expect(text).toContain(source)
    expect(text).toContain("menus | 1 | INCOMPLETA: había 2")
    expect(text).toContain("stripe_invoices | 0 | ERROR: HTTP 500")
  })
})
