import { describe, expect, it } from "vitest"
import fs from "fs"
import path from "path"
import { GENERAL_HELP, HELP_CONTEXTS, helpContextFor, shotUrl, topQuestions, unknownTours } from "./help-context"
import { SUPPORT_CATEGORIES, type HelpEntry } from "./core"

const LANGS = ["es", "en", "da", "fr", "pt", "zh"]
const manual = (lang: string): HelpEntry[] => JSON.parse(fs.readFileSync(path.resolve(`public/help/manual-${lang}.json`), "utf8"))

describe("ayuda según la pantalla (docs/368)", () => {
  it("cada ruta encuentra su módulo, también en subpáginas y con parámetros", () => {
    expect(helpContextFor("/ingredientes")?.label).toBe("nav_ingredientes")
    expect(helpContextFor("/ficha-tecnica/abc?x=1")?.tour).toBe("ficha-tecnica")
    expect(helpContextFor("/business/123/ordenes-compra")?.route).toBe("/ordenes-compra")
    expect(helpContextFor("/configuracion")).toBeNull()
    expect(helpContextFor(null)).toBeNull()
  })

  it("los tutoriales nombrados existen y las categorías son del chat", () => {
    expect(unknownTours()).toEqual([])
    const ids = new Set<string>(SUPPORT_CATEGORIES.map((c) => c.id))
    for (const c of HELP_CONTEXTS) expect(ids.has(c.category), c.route).toBe(true)
  })

  it("los capítulos existen en el manual de los 6 idiomas y dan preguntas", () => {
    for (const lang of LANGS) {
      const index = manual(lang)
      const chapterIds = new Set(index.map((e) => e.chapterId))
      for (const c of [...HELP_CONTEXTS, { route: "general", ...GENERAL_HELP }]) {
        for (const ch of c.chapters) expect(chapterIds.has(ch), `${lang} ${c.route} ${ch}`).toBe(true)
        expect(topQuestions(index, c.chapters).length, `${lang} ${c.route}`).toBeGreaterThan(0)
      }
    }
  })

  it("las capturas existen en los 6 idiomas (scripts/build-help-shots.mjs)", () => {
    const shots = new Set([...HELP_CONTEXTS.map((c) => c.shot), GENERAL_HELP.shot].filter(Boolean) as string[])
    for (const lang of LANGS) for (const s of shots) expect(fs.existsSync(path.resolve("public" + shotUrl(s, lang))), `${lang} ${s}`).toBe(true)
  })

  it("lo más preguntado no repite la presentación del capítulo", () => {
    const index = manual("es")
    for (const e of topQuestions(index, ["ingredientes"], 10)) expect(e.section).not.toBe(e.chapter)
  })
})
