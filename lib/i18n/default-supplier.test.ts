import { describe, it, expect } from "vitest"
import translations from "./all-translations"
import { DEFAULT_SUPPLIER_NAMES } from "./default-supplier"
import { SUPPORTED_LANGUAGES, isLanguageLoaded, loadLanguage, translate } from "./translations"

describe("textos por idioma (docs/359)", () => {
  it("«Proveedor general» coincide con el diccionario de cada idioma", () => {
    for (const { code } of SUPPORTED_LANGUAGES) {
      expect(DEFAULT_SUPPLIER_NAMES[code], code).toBe((translations[code] as Record<string, string>).ingredientes_default_supplier)
    }
  })

  it("el español está siempre; los demás se cargan al pedirlos y traducen igual que su diccionario", async () => {
    expect(isLanguageLoaded("es")).toBe(true)
    expect(translate("es", "dish_labels_title")).toBe(translations.es.dish_labels_title)
    await loadLanguage("fr")
    expect(isLanguageLoaded("fr")).toBe(true)
    expect(translate("fr", "dish_labels_title")).toBe((translations.fr as Record<string, string>).dish_labels_title)
  })

  it("un idioma sin cargar o una clave que le falta cae al español, nunca a la clave cruda", () => {
    if (!isLanguageLoaded("zh")) expect(translate("zh", "dish_labels_title")).toBe(translations.es.dish_labels_title)
    const missing = (Object.keys(translations.es) as (keyof typeof translations.es)[]).find((k) => !(k in translations.da))
    if (missing) expect(translate("da", missing)).toBe(translations.es[missing])
  })
})
