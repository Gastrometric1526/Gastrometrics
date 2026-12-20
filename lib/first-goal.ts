/**
 * «¿Qué quieres resolver primero?» (docs/452): se pregunta una vez, al completar el perfil, y la
 * bienvenida termina llevando a esa parte de la app. Se guarda en `user_metadata.first_goal`.
 */
import type { TranslationKey } from "@/lib/i18n/translations"
import type { FeatureKey } from "@/lib/plans"

export const FIRST_GOALS = ["costs", "prices", "inventory", "sales", "events", "learn"] as const
export type FirstGoal = (typeof FIRST_GOALS)[number]

export const isFirstGoal = (v: unknown): v is FirstGoal => FIRST_GOALS.includes(v as FirstGoal)

const DESTINATION: Record<FirstGoal, { href: string; feature: FeatureKey | null; label: TranslationKey }> = {
  costs: { href: "/ficha-tecnica", feature: null, label: "goal_go_costs" },
  prices: { href: "/ficha-tecnica", feature: null, label: "goal_go_costs" },
  inventory: { href: "/inventario", feature: "inventory", label: "goal_go_inventory" },
  sales: { href: "/salon", feature: "pos", label: "goal_go_sales" },
  events: { href: "/menus", feature: "menus", label: "goal_go_events" },
  learn: { href: "/recursos", feature: null, label: "goal_go_learn" },
}

/** Adónde seguir según lo que la persona quiere resolver. Sin la función en su plan, a la Ficha. Puro. */
export function goalDestination(goal: unknown, hasFeature: (f: FeatureKey) => boolean) {
  if (!isFirstGoal(goal)) return null
  const d = DESTINATION[goal]
  return d.feature && !hasFeature(d.feature) ? DESTINATION.costs : d
}
