import { describe, expect, it } from "vitest"
import { consumeMenuEditParams, mepPurchaseTarget, menuEditHref } from "./mep-navigation"

describe("MEP ↔ Menús ↔ Compras", () => {
  it("abre el editor del menú exacto en su ámbito, sin abrir un borrador nuevo", () => {
    expect(menuEditHref("menu 2 & chef", "main")).toBe("/menus?edit=menu+2+%26+chef")
    const href = menuEditHref("menu 2", "biz 1")
    const query = href.split("?")[1]!
    expect(consumeMenuEditParams(query + "&continuar=1")).toEqual({
      menuId: "menu 2",
      remainingHref: "/menus?business=biz+1",
    })
    expect(consumeMenuEditParams("business=biz+1&continuar=1")).toBeNull()
  })

  it("conserva el cálculo del menú completo sin añadir filtros de día o estación", () => {
    expect(mepPurchaseTarget("biz 1", "menu 2", null)).toEqual({
      href: "/business/biz%201/ordenes-compra?fromMenu=menu+2",
      scope: "menu",
    })
  })

  it("solo los encargos llevan fecha de entrega, nunca el filtro de preparación", () => {
    expect(mepPurchaseTarget("main", "booking-id", "2026-12-24")).toEqual({
      href: "/business/main/ordenes-compra?bookings=1&day=2026-12-24",
      scope: "bookings",
    })
  })
})
