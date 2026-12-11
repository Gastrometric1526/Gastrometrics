import { describe, expect, it } from "vitest"
import { readFileSync, readdirSync, statSync } from "fs"
import path from "path"

// docs/390: la papelera guarda la receta en `data` (migración 0005), no en `recipe_data`
// (0001, tabla borrada). «Lugares de fundadoras» filtraba por `recipe_data->>name` y la
// tarea diaria fallaba cada día con «column recipes_trash.recipe_data does not exist».
const ROOT = path.join(__dirname, "..", "..")
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) return name === "node_modules" ? [] : sources(full)
    return /\.(ts|tsx)$/.test(name) && !/\.test\./.test(name) ? [full] : []
  })
}

describe("papelera de recetas: columnas reales", () => {
  it("nadie lee recipes_trash.recipe_data (la columna se llama data)", () => {
    const offenders = [...sources(path.join(ROOT, "lib")), ...sources(path.join(ROOT, "app"))]
      .filter((f) => readFileSync(f, "utf8").includes("recipe_data"))
      .map((f) => path.relative(ROOT, f))
    expect(offenders).toEqual([])
  })
})
