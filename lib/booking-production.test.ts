import { describe, expect, it } from "vitest"
import { bookingDemand, bookingMenus, bookingPortions, kitchenBookings } from "./booking-production"
import { newBooking } from "./bookings"
import { forecastRecipeMultipliers } from "./forecast"
import { buildMep } from "./mep"
import type { Booking, BookingItem } from "@/types/booking"
import type { Menu } from "@/lib/types/menus"
import type { Recipe } from "@/types/recipe"

const item = (p: Partial<BookingItem>): BookingItem => ({ id: "i", sourceType: "recipe", refId: "cake", name: "Pastel", quantity: 1, unitPrice: 0, note: null, ...p })
const booking = (id: string, p: Partial<Booking>): Booking => ({ ...newBooking({ id, number: 1, dueDate: "2026-12-24", channel: "takeaway" }), ...p })
const recipes = [
  { id: "cake", name: "Pastel", yieldAmount: 2, yieldUnit: "un", ingredients: [], procedure: [] },
  { id: "soup", name: "Sopa", yieldAmount: 10, yieldUnit: "porciones", ingredients: [], procedure: [] },
] as unknown as Recipe[]
// Entrada + postre a elegir entre dos: cada opción cuenta la mitad.
const menus = [{
  id: "m", steps: [{ id: "s1", name: "Entrada", order: 1 }, { id: "s2", name: "Postre", order: 2, choice: "one" }],
  items: [{ id: "a", recipeId: "soup", stepId: "s1", enabled: true }, { id: "b", recipeId: "cake", stepId: "s2", enabled: true }, { id: "c", recipeId: "flan", stepId: "s2", enabled: true }],
}] as unknown as Menu[]
const list = [
  booking("b1", { items: [item({ quantity: 3 }), item({ id: "x", sourceType: "custom", refId: "", name: "Entrega" })] }),
  booking("b2", { status: "preparing", dueTime: "09:00", items: [item({ sourceType: "menu", refId: "m", quantity: 40 })] }),
  booking("b3", { status: "quote", items: [item({ quantity: 99 })] }),
  booking("b4", { status: "ready", items: [item({ quantity: 99 })] }),
  booking("b5", { status: "preparing", dueDate: "2026-12-23", items: [item({ quantity: 1 })] }),
]

describe("producción de encargos (docs/448)", () => {
  it("3 pasteles + menú para 40 con postre a elegir entre dos = 23 pasteles, 40 sopas y 20 flanes", () => {
    expect([...bookingPortions([list[0], list[1]], menus)]).toEqual([["cake", 23], ["soup", 40], ["flan", 20]])
  })
  it("la MEP del día lleva solo lo confirmado o en preparación, sin recetas borradas", () => {
    const out = bookingMenus(list, menus, recipes, "main", "Encargos")
    expect(out.map((m) => [m.id, m.items.map((i) => [i.recipeId, i.plannedQuantity])])).toEqual([
      ["bookings:2026-12-23", [["cake", 1]]],
      ["bookings:2026-12-24", [["cake", 23], ["soup", 40]]],
    ])
    const mep = buildMep(out[1], recipes, [])
    expect(mep.dishes.map((d) => [d.name, d.amount, d.multiplier])).toEqual([["Pastel", 23, 11.5], ["Sopa", 40, 4]])
    expect(mep.missingRecipeIds).toEqual([])
  })
  it("compras: recetas completas = porciones ÷ rendimiento; se puede pedir un solo día", () => {
    expect(forecastRecipeMultipliers(bookingDemand(list), recipes, menus)).toEqual({ cake: 12, soup: 4 })
    expect(forecastRecipeMultipliers(bookingDemand(list, "2026-12-23"), recipes, menus)).toEqual({ cake: 0.5 })
  })
  it("cocina: solo lo que está en preparación, lo más próximo primero", () => {
    expect(kitchenBookings(list).map((b) => b.id)).toEqual(["b5", "b2"])
  })
})
