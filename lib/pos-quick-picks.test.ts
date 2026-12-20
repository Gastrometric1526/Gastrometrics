import { describe, expect, it } from "vitest"
import { isFavorite, isSoldOut, pushRecent, sellableKey, toggleFavorite, toggleSoldOut } from "./pos-quick-picks"
import { emptyConfig } from "./pos"

const now = new Date(2026, 11, 20, 12)
const base = emptyConfig(now)

describe("favoritos, agotados y recientes del POS (docs/456)", () => {
  it("la clave es la misma en cualquier carta", () => {
    expect(sellableKey({ sourceType: "recipe", refId: "r1" })).toBe("recipe:r1")
  })
  it("un favorito se marca y se desmarca, sin repetirse", () => {
    const a = toggleFavorite(base, "recipe:r1", now)
    expect(isFavorite(a, "recipe:r1")).toBe(true)
    expect(toggleFavorite(a, "recipe:r1", now).favorites).toEqual([])
  })
  it("agotado vale solo para hoy: mañana vuelve a venderse solo", () => {
    const a = toggleSoldOut(base, "recipe:r1", now)
    expect(isSoldOut(a, "recipe:r1", now)).toBe(true)
    expect(isSoldOut(a, "recipe:r1", new Date(2026, 11, 21, 9))).toBe(false)
    expect(isSoldOut(toggleSoldOut(a, "recipe:r1", now), "recipe:r1", now)).toBe(false)
  })
  it("al marcar, se limpian los agotados de días pasados", () => {
    const old = toggleSoldOut(base, "recipe:viejo", new Date(2026, 11, 19))
    expect(Object.keys(toggleSoldOut(old, "recipe:r1", now).soldOut ?? {})).toEqual(["recipe:r1"])
  })
  it("recientes: el último primero, sin repetir, máximo 8", () => {
    let list: string[] = []
    for (let i = 0; i < 10; i++) list = pushRecent(list, `recipe:${i}`)
    expect(list).toHaveLength(8)
    expect(list[0]).toBe("recipe:9")
    expect(pushRecent(list, "recipe:5")[0]).toBe("recipe:5")
    expect(pushRecent(list, "recipe:5").filter((k) => k === "recipe:5")).toHaveLength(1)
  })
  it("una configuración vieja sin estas listas sigue funcionando", () => {
    expect(isFavorite(base, "recipe:r1")).toBe(false)
    expect(isSoldOut(base, "recipe:r1", now)).toBe(false)
  })
})
