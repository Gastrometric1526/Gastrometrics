import { describe, expect, it } from "vitest"
import fs from "fs"
import path from "path"

// docs/457 (pedido del dueño): todas las ventanas, avisos y paneles con el mismo estilo. Las piezas
// base toman sus clases de overlay-styles.ts y las pantallas no las cambian a mano.
function tsxFiles(dir: string): string[] {
  const out: string[] = []
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name !== "node_modules" && e.name !== ".next" && !p.endsWith(path.join("components", "ui"))) out.push(...tsxFiles(p))
    } else if (p.endsWith(".tsx") && !p.endsWith(".test.tsx")) out.push(p)
  }
  return out
}
const files = [...tsxFiles("app"), ...tsxFiles("components")].map((f) => ({ f, s: fs.readFileSync(f, "utf8") }))

describe("estilo único de ventanas (docs/457)", () => {
  it("Dialog, AlertDialog y Sheet usan las clases compartidas", () => {
    for (const f of ["dialog.tsx", "alert-dialog.tsx", "sheet.tsx"]) {
      const s = fs.readFileSync(path.join("components", "ui", f), "utf8")
      for (const k of ["OVERLAY_BACKDROP", "OVERLAY_HEADER", "OVERLAY_TITLE", "OVERLAY_DESCRIPTION", "OVERLAY_FOOTER"]) expect(s, `${f}: ${k}`).toContain(k)
    }
  })
  it("ningún título de ventana cambia su tamaño ni lo centra", () => {
    const bad = files.flatMap(({ f, s }) => [...s.matchAll(/<(?:Dialog|AlertDialog|Sheet)Title className="([^"]*)"/g)].filter((m) => /\btext-(xl|2xl|3xl|center)\b|\bfont-bold\b/.test(m[1])).map(() => f))
    expect(bad).toEqual([])
  })
  it("ningún pie de ventana desordena los botones ni los achica", () => {
    const bad: string[] = []
    for (const { f, s } of files) {
      for (const m of s.matchAll(/<((?:Dialog|AlertDialog|Sheet)Footer)\b([^>]*)>([\s\S]*?)<\/\1>/g)) {
        const cls = /className="([^"]*)"/.exec(m[2])?.[1] ?? ""
        // flex-col sin reverse pone el botón secundario arriba en el celular.
        if (/(^|\s)flex-col(\s|$)/.test(cls) && !/sm:flex-col/.test(cls)) bad.push(`${f}: ${cls}`)
        if (/<Button\b[^>]*\ssize="sm"/.test(m[3])) bad.push(`${f}: botón size="sm" en el pie`)
      }
    }
    expect(bad).toEqual([])
  })
})
