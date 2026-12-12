import { describe, expect, it } from "vitest"
import { continueItems } from "./continue-drafts"

describe("continueItems (Continúa donde lo dejaste, docs/407)", () => {
  it("sin borradores no hay nada", () => {
    expect(continueItems({}, null)).toEqual([])
  })

  it("lleva a cada formulario, el más reciente primero, con su nombre", () => {
    const items = continueItems(
      {
        recipe: { savedAt: "2026-12-10T10:00:00.000Z", name: "Pollo al horno" },
        ingredient: { savedAt: "2026-12-11T10:00:00.000Z", name: "" },
        menu: { savedAt: "2026-12-09T10:00:00.000Z", name: "Boda" },
      },
      null,
    )
    expect(items.map((i) => i.kind)).toEqual(["ingredient", "recipe", "menu"])
    expect(items[0]).toMatchObject({ href: "/ingredientes?continuar=1", name: null })
    expect(items[1]).toMatchObject({ href: "/ficha-tecnica", name: "Pollo al horno" })
    expect(items[2].href).toBe("/menus?continuar=1")
  })

  it("dentro de un negocio, el enlace lleva el negocio", () => {
    const items = continueItems(
      { purchaseOrder: { savedAt: "2026-12-11T10:00:00.000Z" }, inventory: { savedAt: "2026-12-10T10:00:00.000Z" } },
      "b1",
    )
    expect(items.map((i) => i.href)).toEqual(["/ordenes-compra?continuar=1&business=b1", "/inventario?continuar=1&business=b1"])
    expect(continueItems({ recipe: { savedAt: "2026-12-11T10:00:00.000Z" } }, "b1")[0].href).toBe("/ficha-tecnica?business=b1")
  })
})
