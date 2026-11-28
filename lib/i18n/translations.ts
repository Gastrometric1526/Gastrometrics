// Diccionario de traducciones. Ver documento de continuidad para el alcance real:
// cubre la navegación principal, el panel de configuración, inicio de sesión/registro,
// el dashboard y los botones/etiquetas más comunes de toda la app — NO cubre cada
// texto de las 260+ pantallas del proyecto, eso queda pendiente como trabajo futuro
// (ver plan de prioridades). Se traduce solo texto visible al usuario, nunca claves
// internas, nombres de campos de datos, ni contenido que el propio usuario escribió
// (nombres de recetas, ingredientes, negocios, etc. — eso es su contenido, no de la UI).
// Desde docs/359 los textos viven en lib/i18n/locales/<idioma>.ts (uno por idioma).

import es from "./locales/es"

export const SUPPORTED_LANGUAGES = [
  { code: "es", name: "Español" },
  { code: "en", name: "English" },
  { code: "da", name: "Dansk" },
  { code: "fr", name: "Français" },
  { code: "pt", name: "Português" },
  { code: "zh", name: "中文" },
] as const

export type LanguageCode = (typeof SUPPORTED_LANGUAGES)[number]["code"]

export type TranslationKey = keyof typeof es

type Dictionary = Record<string, string>

/**
 * Carga por idioma (docs/359). Antes los 6 idiomas viajaban juntos en el paquete de TODAS las
 * pantallas (~944 KB comprimidos de 1.15 MB). Ahora el español va siempre (es el idioma por
 * defecto y el respaldo de cualquier clave que falte) y los demás se descargan solo al usarlos:
 * contexts/language-context.tsx llama a `loadLanguage` antes de cambiar de idioma.
 */
const loaded: Partial<Record<LanguageCode, Dictionary>> = { es }

const loaders: Record<Exclude<LanguageCode, "es">, () => Promise<{ default: Dictionary }>> = {
  en: () => import("./locales/en"),
  da: () => import("./locales/da"),
  fr: () => import("./locales/fr"),
  pt: () => import("./locales/pt"),
  zh: () => import("./locales/zh"),
}

export function isLanguageLoaded(language: LanguageCode): boolean {
  return Boolean(loaded[language])
}

/** Descarga los textos de un idioma (una sola vez). Si falla, se sigue en español. */
export async function loadLanguage(language: LanguageCode): Promise<void> {
  if (loaded[language] || language === "es") return
  const mod = await loaders[language]()
  loaded[language] = mod.default
}

export function translate(language: LanguageCode, key: TranslationKey): string {
  return loaded[language]?.[key] ?? (es as Dictionary)[key] ?? key
}

// BUG CORREGIDO: varias pantallas formateaban fechas con `toLocaleDateString("es-ES", ...)`
// fijo, sin importar el idioma activo — una pantalla ya traducida a inglés seguía
// mostrando "22 de agosto de 2026" en vez de "August 22, 2026". Este mapeo se usa en
// vez del código de idioma corto (que Intl no acepta de forma fiable para todos los
// casos) para pasar a `toLocaleDateString`/`toLocaleString`.
const DATE_LOCALES: Record<LanguageCode, string> = {
  es: "es-ES",
  en: "en-US",
  da: "da-DK",
  fr: "fr-FR",
  pt: "pt-BR",
  zh: "zh-CN",
}

export function getDateLocale(language: LanguageCode): string {
  return DATE_LOCALES[language] || DATE_LOCALES.es
}
