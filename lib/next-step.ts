/**
 * «Sigue con esto» (docs/453, pedido del dueño): una sola sugerencia según lo que el negocio ya
 * tiene. Nunca lo ya hecho, ni lo que el plan o los permisos no incluyen, ni lo que la persona ya
 * abrió o cerró (`seen`). Puro; la pinta components/next-step-card.tsx.
 */
import type { FeatureKey } from "@/lib/plans"

export type NextStepId = "recipe" | "price" | "menu" | "mep" | "count" | "order" | "reports"
export type NextStepPlace = "dashboard" | "ingredients" | "recipes" | "menus" | "mep" | "inventory" | "sales"

export interface KitchenState {
  ingredients: number
  /** Platos, sin subrecetas. */
  recipes: number
  withoutPrice: { id: string; name: string }[]
  menus: number
  inventory: number
  /** Productos con poco o nada en existencia. */
  low: number
  openOrders: number
  salesDays: number
}

export interface NextStep {
  id: NextStepId
  href: string
  params: Record<string, string>
}

/** Qué se puede sugerir en cada pantalla, en orden. Precio y faltantes ya salen en «Qué hacer hoy». */
const ORDER: Record<NextStepPlace, NextStepId[]> = {
  dashboard: ["recipe", "menu", "mep", "count", "reports"],
  ingredients: ["recipe"],
  recipes: ["price", "menu"],
  menus: ["mep"],
  mep: ["count", "order"],
  inventory: ["order"],
  sales: ["reports"],
}

const STEPS: Record<NextStepId, { feature: FeatureKey; href: string; due: (k: KitchenState) => boolean }> = {
  recipe: { feature: "recipes", href: "/ficha-tecnica", due: (k) => k.ingredients > 0 && k.recipes === 0 },
  price: { feature: "recipes", href: "/ficha-tecnica", due: (k) => k.withoutPrice.length > 0 },
  menu: { feature: "menus", href: "/menus", due: (k) => k.recipes >= 3 && k.menus === 0 },
  mep: { feature: "mep", href: "/mep", due: (k) => k.menus > 0 },
  count: { feature: "inventory", href: "/inventario", due: (k) => k.recipes > 0 && k.inventory === 0 },
  order: { feature: "purchase_orders_manual", href: "/menu-y-compras", due: (k) => k.low > 0 && k.openOrders === 0 },
  reports: { feature: "stats_panorama", href: "/estadisticas", due: (k) => k.salesDays > 0 },
}

export function nextStep(place: NextStepPlace, k: KitchenState, has: (f: FeatureKey) => boolean, seen: ReadonlySet<string>, businessId?: string | null): NextStep | null {
  const id = ORDER[place].find((step) => !seen.has(step) && has(STEPS[step].feature) && STEPS[step].due(k))
  if (!id) return null
  const recipe = id === "price" ? k.withoutPrice[0] : null
  const query = new URLSearchParams()
  if (businessId && businessId !== "main") query.set("business", businessId)
  if (recipe) query.set("mode", "edit")
  const qs = query.toString()
  return {
    id,
    href: `${STEPS[id].href}${recipe ? `/${recipe.id}` : ""}${qs ? `?${qs}` : ""}`,
    params: { name: recipe?.name ?? "", n: String(id === "order" ? k.low : k.recipes) },
  }
}
