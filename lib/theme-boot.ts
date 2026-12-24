/**
 * Tema antes del primer pintado (docs/389).
 *
 * - Páginas públicas: siempre Naranja Brasa y modo claro (identidad del sitio, pedido del dueño),
 *   sin importar el tema de quien haya iniciado sesión en ese navegador.
 * - Pantallas de la app: el color guardado (el del negocio de la dirección si tiene uno propio;
 *   si no, el de la persona) se pone en <html data-theme> antes de pintar. Desde que cada tema
 *   cambia también el fondo, las tarjetas y el menú, esperar a ThemeInitializer (después de
 *   hidratar) dejaba ver un destello del papel hueso al recargar o al entrar a un negocio.
 *   ThemeInitializer sigue siendo quien corrige con lo guardado en la cuenta.
 *
 * Una sola lista de rutas públicas para el script y para components/theme-initializer.tsx
 * (antes eran dos listas y ya no coincidían).
 */

import { CURATED_THEMES, DEFAULT_THEME_SLUG, LEGACY_THEME_MAP } from "./theme-colors"

export const MARKETING_ROUTE_PATTERNS: RegExp[] = [
  /^\/$/,
  /^\/about$/,
  /^\/planes$/,
  /^\/contacto$/,
  /^\/terminos-de-uso$/,
  /^\/politica-privacidad$/,
  /^\/caracteristicas(\/|$)/,
  /^\/recursos(\/|$)/,
  /^\/software(\/|$)/,
  /^\/calculadora-food-cost$/,
  /^\/herramientas(\/|$)/,
  /^\/para(\/|$)/,
]

export function isMarketingRoute(pathname: string | null | undefined): boolean {
  if (!pathname) return false
  return MARKETING_ROUTE_PATTERNS.some((pattern) => pattern.test(pathname))
}

/** Preferencia sin resolver del usuario, distinta de light/dark del OS. */
export type DisplayPreference = "light" | "dark" | "system"
export function displayPreference(value: unknown): DisplayPreference {
  return value === "light" || value === "dark" ? value : "system"
}

/** Escribe la preferencia que gobierna superficies, no las clases de next-themes. */
export function applyDisplayPreference(root: HTMLElement, preference: unknown, marketing: boolean): void {
  root.setAttribute("data-display-mode", marketing ? "marketing" : displayPreference(preference))
}

/** Script en línea de app/layout.tsx (después de next-themes y antes de pintar). */
export function themeBootScript(): string {
  const patterns = MARKETING_ROUTE_PATTERNS.map((r) => r.toString()).join(",")
  const aliases = JSON.stringify({ ...LEGACY_THEME_MAP, ...Object.fromEntries(CURATED_THEMES.map((t) => [t.slug, t.slug])) })
  return `(function(){try{var d=document.documentElement;var p=window.location.pathname;var pub=[${patterns}].some(function(r){return r.test(p)});if(pub){d.classList.remove("dark");d.setAttribute("data-display-mode","marketing");d.setAttribute("data-theme","naranja-brasa");return}var mode=localStorage.getItem("theme");d.setAttribute("data-display-mode",mode==="light"||mode==="dark"?mode:"system");var m=p.match(/^\\/business\\/([^\\/?#]+)/);var b=m?m[1]:new URLSearchParams(window.location.search).get("business");var t=null;if(b&&b!=="main"){t=localStorage.getItem("business_"+b+"_color_theme");if(t==="user")t=null}if(!t)t=localStorage.getItem("main_color_theme");var aliases=${aliases};d.setAttribute("data-theme",Object.prototype.hasOwnProperty.call(aliases,t)?aliases[t]:"${DEFAULT_THEME_SLUG}")}catch(e){}})();`
}
