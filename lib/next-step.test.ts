import { describe, expect, it } from "vitest"
import { nextStep, type KitchenState } from "./next-step"

const base: KitchenState = { ingredients: 5, recipes: 3, withoutPrice: [], menus: 1, inventory: 4, low: 0, openOrders: 0, salesDays: 2 }
const all = () => true
const none = new Set<string>()
const id = (place: Parameters<typeof nextStep>[0], change: Partial<KitchenState>, has = all as (f: string) => boolean, seen: ReadonlySet<string> = none) => nextStep(place, { ...base, ...change }, has, seen)?.id ?? null

describe("«Sigue con esto» (docs/453)", () => {
  it("cada pantalla sugiere lo que sigue con lo que ya hay", () => {
    expect(id("ingredients", { recipes: 0 })).toBe("recipe")
    expect(id("recipes", { withoutPrice: [{ id: "r1", name: "Flan" }] })).toBe("price")
    expect(id("recipes", { menus: 0 })).toBe("menu")
    expect(id("menus", {})).toBe("mep")
    expect(id("mep", { inventory: 0 })).toBe("count")
    expect(id("mep", { low: 3 })).toBe("order")
    expect(id("inventory", { low: 3 })).toBe("order")
    expect(id("sales", {})).toBe("reports")
  })
  it("nunca sugiere lo ya hecho", () => {
    expect(id("ingredients", {})).toBeNull()
    expect(id("recipes", {})).toBeNull()
    expect(id("inventory", { low: 3, openOrders: 1 })).toBeNull()
    expect(id("sales", { salesDays: 0 })).toBeNull()
    expect(id("dashboard", { ingredients: 0, recipes: 0, menus: 0, inventory: 0, salesDays: 0 })).toBeNull()
  })
  it("salta lo que el plan no incluye y lo ya visto", () => {
    expect(id("recipes", { menus: 0 }, (f) => f !== "menus")).toBeNull()
    expect(id("dashboard", { menus: 0, inventory: 0 }, (f) => f !== "menus")).toBe("count")
    expect(id("dashboard", {}, all, new Set(["mep"]))).toBe("reports")
  })
  it("lleva al mismo negocio y a la receta concreta", () => {
    expect(nextStep("recipes", { ...base, withoutPrice: [{ id: "r1", name: "Flan" }] }, all, none, "b1")).toEqual({ id: "price", href: "/ficha-tecnica/r1?business=b1&mode=edit", params: { name: "Flan", n: "3" } })
    expect(nextStep("menus", base, all, none, "main")?.href).toBe("/mep")
  })
})
