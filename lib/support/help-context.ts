/**
 * Ayuda según la pantalla (docs/368, pedido del dueño: «me gusta la C»). El panel de ayuda
 * sabe en qué módulo está la persona y le muestra, de arriba abajo: una captura real de esa
 * pantalla (las del manual, manual/shots → public/help/shots), lo más preguntado ahí (secciones
 * del manual de esos capítulos), el tutorial de la pantalla y, al final, «Escribir».
 *
 * Una ruta nueva del menú se suma aquí con sus capítulos del manual (chapterId de
 * manual/content/*.mjs), su captura si la hay, su tutorial (slug de TOUR_PAGES) y la categoría
 * con la que se abre el chat (lib/support/core.ts SUPPORT_CATEGORIES).
 */

import type { HelpEntry, SupportCategory } from "@/lib/support/core"
import { TOUR_PAGES } from "@/lib/tour-links"
import type { TranslationKey } from "@/lib/i18n/translations"

export interface HelpContext {
  /** Prefijo de ruta que activa este contexto. */
  route: string
  /** Nombre del módulo (clave del menú lateral). */
  label: TranslationKey
  /** Capítulos del manual de donde salen las preguntas. */
  chapters: string[]
  /** Captura de public/help/shots/<idioma>/ (las mismas del manual). */
  shot?: string
  /** Tutorial de la pantalla (slug de TOUR_PAGES). */
  tour?: string
  /** Categoría con la que se abre el chat desde aquí. */
  category: SupportCategory
}

/** El orden importa: gana el prefijo más largo, así que da igual, pero se deja agrupado por módulo. */
export const HELP_CONTEXTS: HelpContext[] = [
  { route: "/dashboard", label: "nav_dashboard", chapters: ["bienvenida", "problemas"], shot: "01-dashboard.jpg", category: "otro" },
  { route: "/ingredientes", label: "nav_ingredientes", chapters: ["ingredientes"], shot: "02-ingredientes.jpg", tour: "ingredientes", category: "ingredientes" },
  { route: "/ficha-tecnica", label: "nav_ficha_tecnica", chapters: ["ficha", "subrecetas", "barra", "formulas"], shot: "03-ficha-tecnica.jpg", tour: "ficha-tecnica", category: "ficha" },
  { route: "/mis-recetas", label: "nav_mis_recetas", chapters: ["ficha", "subrecetas"], shot: "06-mis-recetas.jpg", tour: "mis-recetas", category: "ficha" },
  { route: "/inventario", label: "nav_inventario", chapters: ["inventario"], shot: "07-inventario.jpg", tour: "inventario", category: "inventario" },
  { route: "/menus", label: "nav_menus", chapters: ["menus"], shot: "08-menus.jpg", tour: "menus", category: "menus" },
  { route: "/mep", label: "nav_mep", chapters: ["menus"], shot: "08b-mep.jpg", tour: "mep", category: "menus" },
  { route: "/menu-y-compras", label: "nav_ordenes_compra", chapters: ["compras"], shot: "09-ordenes-compra.jpg", tour: "ordenes-compra", category: "compras" },
  { route: "/ordenes-compra", label: "nav_ordenes_compra", chapters: ["compras"], shot: "09-ordenes-compra.jpg", tour: "ordenes-compra", category: "compras" },
  { route: "/procesar-ordenes", label: "nav_ordenes_compra", chapters: ["compras"], shot: "09-ordenes-compra.jpg", tour: "procesar-ordenes", category: "compras" },
  { route: "/ventas", label: "nav_ventas", chapters: ["ventas"], shot: "10-ventas.jpg", tour: "ventas", category: "ventas" },
  { route: "/facturas", label: "nav_ventas", chapters: ["ventas"], shot: "10-ventas.jpg", category: "ventas" },
  { route: "/salon", label: "nav_salon", chapters: ["salon"], shot: "14-pos.jpg", tour: "salon", category: "ventas" },
  { route: "/estadisticas", label: "nav_estadisticas", chapters: ["reportes"], shot: "11-reportes.jpg", tour: "estadisticas", category: "ventas" },
  { route: "/mi-plan", label: "mi_plan_title", chapters: ["planes", "invita"], shot: "12-mi-plan.jpg", tour: "mi-plan", category: "planes" },
  { route: "/equipo", label: "nav_equipo", chapters: ["equipo", "invitado"], shot: "23-equipo.jpg", tour: "equipo", category: "cuenta" },
  { route: "/negocios", label: "nav_negocios", chapters: ["cuenta"], tour: "negocios", category: "cuenta" },
  { route: "/business", label: "nav_negocios", chapters: ["cuenta"], category: "cuenta" },
]

/** Lo que se muestra fuera de un módulo (o en una ruta que no está en la lista). */
export const GENERAL_HELP: Omit<HelpContext, "route" | "label"> = {
  chapters: ["bienvenida", "problemas"],
  shot: "01-dashboard.jpg",
  category: "otro",
}

/** El contexto de ayuda de una ruta, o null si es una pantalla general. */
export function helpContextFor(pathname: string | null | undefined): HelpContext | null {
  const path = (pathname || "").split("?")[0].split("#")[0]
  if(/^\/business\/[^/]+\/ordenes-compra(?:\/|$)/.test(path))return HELP_CONTEXTS.find(c=>c.route==="/ordenes-compra")??null
  let best: HelpContext | null = null
  for (const c of HELP_CONTEXTS) {
    if (path === c.route || path.startsWith(`${c.route}/`)) {
      if (!best || c.route.length > best.route.length) best = c
    }
  }
  return best
}

/**
 * Lo más preguntado en la pantalla: las secciones de sus capítulos, en el orden del manual,
 * sin la presentación del capítulo (la sección que se llama igual que el capítulo).
 */
export function topQuestions(index: HelpEntry[], chapters: string[], limit = 4): HelpEntry[] {
  const out: HelpEntry[] = []
  for (const chapterId of chapters) {
    for (const e of index) {
      if (e.chapterId !== chapterId || e.section === e.chapter) continue
      out.push(e)
      if (out.length >= limit) return out
    }
  }
  return out
}

/** Ruta de la captura en el idioma de la persona. */
export function shotUrl(shot: string, language: string): string {
  return `/help/shots/${language}/${shot}`
}

/** Comprueba que cada tutorial nombrado exista (lo usa la prueba). */
export function unknownTours(): string[] {
  return HELP_CONTEXTS.filter((c) => c.tour && !TOUR_PAGES[c.tour]).map((c) => c.route)
}
