// «Proveedor general» en los 6 idiomas (docs/359): Ingredientes lo reconoce en cualquiera de
// ellos sin descargar los demás diccionarios. lib/i18n/default-supplier.test.ts comprueba que
// coincide con ingredientes_default_supplier de cada idioma.

import type { LanguageCode } from "./translations"

export const DEFAULT_SUPPLIER_NAMES: Record<LanguageCode, string> = {
  es: "Proveedor general",
  en: "General Supplier",
  da: "Generel leverandør",
  fr: "Fournisseur général",
  pt: "Fornecedor geral",
  zh: "普通供应商",
}
