import { describe, expect, it } from "vitest"
import { readFileSync } from "fs"
import path from "path"

// docs/390 (pedido del dueño): nada flotante toca el borde de la pantalla. Menús, listas,
// globos y ventanitas guardan 12 px del borde (SCREEN_EDGE_GAP) y nunca son más anchos que la
// pantalla menos ese espacio; las ventanas (Dialog/AlertDialog) guardan 16 px en el celular.
const read = (f: string) => readFileSync(path.join(__dirname, f), "utf8")

describe("separación del borde de la pantalla", () => {
  for (const file of ["popover.tsx", "dropdown-menu.tsx", "select.tsx", "tooltip.tsx"]) {
    it(`${file}: usa SCREEN_EDGE_GAP como collisionPadding`, () => {
      const src = read(file)
      const contents = src.match(/Content = React\.forwardRef/g)?.length ?? 0
      expect(contents).toBeGreaterThan(0)
      expect(src.match(/collisionPadding = SCREEN_EDGE_GAP/g)?.length ?? 0).toBe(contents)
      expect(src).toContain("max-w-[calc(100vw-1.5rem)]")
    })
  }
  for (const file of ["dialog.tsx", "alert-dialog.tsx"]) {
    it(`${file}: 16 px a cada lado en el celular`, () => {
      expect(read(file)).toContain("w-[calc(100%-2rem)]")
    })
  }
  it("el espacio es de 12 px", async () => {
    const { SCREEN_EDGE_GAP } = await import("./screen-edge")
    expect(SCREEN_EDGE_GAP).toBe(12)
  })
})
