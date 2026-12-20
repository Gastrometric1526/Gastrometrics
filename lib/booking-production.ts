/**
 * Lo que hay que producir para los encargos (docs/448): alimenta la MEP, la cocina y la lista de
 * compra con las mismas funciones de los menús y del pronóstico. Puro. Un cargo a mano o un
 * producto sin receta no se cocina: queda fuera.
 */
import { menuItemShares } from "@/lib/menu-shares"
import type { ForecastDay } from "@/lib/forecast"
import type { Menu } from "@/lib/types/menus"
import type { Booking } from "@/types/booking"
import type { Recipe } from "@/types/recipe"

/** En firme y todavía sin cocinar. Una cotización no se produce y lo «listo» ya está hecho. */
export const toProduce = (b: Pick<Booking, "status" | "sale">): boolean => !b.sale && (b.status === "confirmed" || b.status === "preparing")

export const BOOKING_MENU_PREFIX = "bookings:"
export const isBookingMenu = (id: string): boolean => id.startsWith(BOOKING_MENU_PREFIX)

/** Porciones por receta, con los menús abiertos en sus platos. */
export function bookingPortions(bookings: Booking[], menus: Menu[]): Map<string, number> {
  const out = new Map<string, number>()
  const add = (id: string, n: number) => out.set(id, Math.round(((out.get(id) ?? 0) + n) * 1000) / 1000)
  for (const b of bookings) {
    for (const i of b.items) {
      if (i.sourceType === "recipe") add(i.refId, i.quantity)
      if (i.sourceType !== "menu") continue
      const menu = menus.find((m) => m.id === i.refId)
      for (const s of menu ? menuItemShares(menu) : []) add(s.recipeId, i.quantity * s.share)
    }
  }
  return out
}

/** Un «menú» por día de entrega, para abrirlo en la MEP como cualquier otro. No se guarda. */
export function bookingMenus(bookings: Booking[], menus: Menu[], recipes: Pick<Recipe, "id">[], businessId: string, name: string): Menu[] {
  const known = new Set(recipes.map((r) => r.id))
  const days = [...new Set(bookings.filter((b) => toProduce(b) && b.dueDate).map((b) => b.dueDate))].sort()
  return days.flatMap((day) => {
    const portions = [...bookingPortions(bookings.filter((b) => toProduce(b) && b.dueDate === day), menus)].filter(([id, n]) => known.has(id) && n > 0)
    if (!portions.length) return []
    const id = `${BOOKING_MENU_PREFIX}${day}`
    return [{
      id, businessId, name, serviceDate: day, plannedServings: null, steps: [], createdAt: day, updatedAt: day,
      items: portions.map(([recipeId, plannedQuantity]) => ({ id: `${id}:${recipeId}`, recipeId, stepId: "", section: "fuerte" as const, enabled: true, plannedQuantity })),
    }]
  })
}

/** Los encargos como días de venta, para usar la misma lista de compra del pronóstico. */
export function bookingDemand(bookings: Booking[], day?: string | null): ForecastDay[] {
  return bookings
    .filter((b) => toProduce(b) && (!day || b.dueDate === day))
    .map((b) => ({
      day: b.dueDate, weekday: 0, basis: [], revenue: 0,
      items: b.items.filter((i) => i.sourceType !== "custom").map((i) => ({
        key: i.id, recipeId: i.sourceType === "recipe" ? i.refId : null, menuId: i.sourceType === "menu" ? i.refId : null, name: i.name, quantity: i.quantity,
      })),
    }))
}

/** Lo que cocina tiene en marcha, lo que se entrega antes primero. */
export function kitchenBookings(bookings: Booking[]): Booking[] {
  return bookings.filter((b) => b.status === "preparing" && !b.sale).sort((a, b) => `${a.dueDate} ${a.dueTime ?? "99"}`.localeCompare(`${b.dueDate} ${b.dueTime ?? "99"}`) || a.number - b.number)
}
