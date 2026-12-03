/**
 * Orden de los módulos para las ventanas de invitación (docs/269, desde docs/367 las decide
 * lib/invites.ts): la línea de uso del sistema, primero lo que alimenta a lo demás
 * (ingredientes → fichas → inventario → menús → compras → ventas → POS → reportes → equipo).
 *
 * Un módulo nuevo del menú se suma aquí, a `ModuleActivityTracker` (para que cuenten sus
 * visitas), a `moduleUsed` (lib/invites.ts) y a `nudge_why_*`/`nudge_first_*` en los 6 idiomas.
 */

/** Ruta del menú → módulo del registro de actividad (lib/services/activity-log.ts). */
export const NUDGE_ORDER: { href: string; module: string; slug: string }[] = [
  { href: "/ingredientes", module: "ingredientes", slug: "ingredientes" },
  { href: "/ficha-tecnica", module: "ficha_tecnica", slug: "ficha" },
  { href: "/mis-recetas", module: "recetas", slug: "recetas" },
  { href: "/inventario", module: "inventario", slug: "inventario" },
  { href: "/menus", module: "menus", slug: "menus" },
  { href: "/mep", module: "mep", slug: "mep" },
  { href: "/menu-y-compras", module: "ordenes_compra", slug: "ordenes" },
  { href: "/ventas", module: "ventas", slug: "ventas" },
  { href: "/salon", module: "salon", slug: "salon" },
  { href: "/estadisticas", module: "estadisticas", slug: "reportes" },
  { href: "/equipo", module: "equipo", slug: "equipo" },
]
