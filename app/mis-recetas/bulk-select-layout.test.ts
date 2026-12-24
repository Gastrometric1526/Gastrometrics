import { describe, expect, it } from "vitest"
import { readFileSync } from "fs"
import path from "path"

// docs/390: al «Seleccionar» recetas, la casilla flotaba en la esquina de la tarjeta y tapaba
// el nombre («☐lsa de tomate» en el celular). Ahora la tarjeta deja una columna para la casilla.
const page = readFileSync(path.join(__dirname, "page.tsx"), "utf8")

describe("selección de varias recetas", () => {
  it("la tarjeta deja sitio a la casilla mientras se elige", () => {
    expect(page).toMatch(/className=\{`relative(?: min-w-0)?\$\{bulk\.active \? " pl-10" : ""\}`\}/)
  })
  it("la casilla va en esa columna, no encima del contenido", () => {
    expect(page).toContain('data-bulk-check=""')
    expect(page).not.toMatch(/absolute inset-0 z-10 flex items-start justify-start rounded-lg p-3/)
  })
})
