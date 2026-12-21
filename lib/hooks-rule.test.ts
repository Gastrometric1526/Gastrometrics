import { describe, expect, it } from "vitest"
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"

/**
 * Un hook detrás de `&&`, `||` o `??` se llama solo a veces: cuando cambia la condición (por
 * ejemplo, al terminar de cargar el plan) React cuenta otro número de hooks y la pantalla se cae.
 * Pasó en /salon (docs/457): «Algo falló en esta pantalla» al abrir el POS.
 */
const ROOTS = ["app", "components", "contexts", "lib", "hooks"]
const CONDITIONAL_HOOK = /(&&|\|\||\?\?)\s*use[A-Z][A-Za-z]*\(/

function files(dir: string): string[] {
  let out: string[] = []
  let entries: string[] = []
  try { entries = readdirSync(dir) } catch { return out }
  for (const name of entries) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) out = out.concat(files(path))
    else if (/\.(tsx|ts)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(path)
  }
  return out
}

describe("reglas de los hooks", () => {
  it("ningún hook se llama detrás de &&, || o ??", () => {
    const bad = ROOTS.flatMap(files).flatMap((f) =>
      readFileSync(f, "utf8").split("\n").flatMap((line, i) => (CONDITIONAL_HOOK.test(line) ? [`${f}:${i + 1}: ${line.trim()}`] : [])),
    )
    expect(bad).toEqual([])
  })
})
