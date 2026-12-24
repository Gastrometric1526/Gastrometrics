/** Enlaces explícitos entre MEP, Menús y Compras. La MEP puede filtrar el trabajo por
 * día y estación, pero Compras conserva su cálculo existente: todo el menú o los encargos
 * con esa fecha de entrega. No se debe cambiar la cantidad por el filtro de presentación. */
export function menuEditHref(menuId: string, businessId: string): string {
  const params = new URLSearchParams({ edit: menuId })
  if (businessId !== "main") params.set("business", businessId)
  return `/menus?${params}`
}

export function mepPurchaseTarget(businessId: string, menuId: string, bookingDeliveryDate: string | null) {
  const route = `/business/${encodeURIComponent(businessId)}/ordenes-compra`
  if (bookingDeliveryDate !== null) {
    return { href: `${route}?${new URLSearchParams({ bookings: "1", day: bookingDeliveryDate })}`, scope: "bookings" as const }
  }
  return { href: `${route}?${new URLSearchParams({ fromMenu: menuId })}`, scope: "menu" as const }
}

export function consumeMenuEditParams(query: string) {
  const params = new URLSearchParams(query)
  const menuId = params.get("edit")
  if (!menuId) return null
  params.delete("edit")
  // Un enlace explícito a un menú prevalece sobre abrir automáticamente un borrador nuevo.
  params.delete("continuar")
  return { menuId, remainingHref: params.size ? `/menus?${params}` : "/menus" }
}
