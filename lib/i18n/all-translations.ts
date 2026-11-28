// Los textos de los 6 idiomas juntos, para pruebas y código de servidor que los necesitan todos
// a la vez (docs/359). La interfaz NO debe importar este archivo: usa lib/i18n/translations.ts,
// que carga solo el idioma activo.

import es from "./locales/es"
import en from "./locales/en"
import da from "./locales/da"
import fr from "./locales/fr"
import pt from "./locales/pt"
import zh from "./locales/zh"
import type { LanguageCode } from "./translations"

const translations = { es, en, da, fr, pt, zh } satisfies Record<LanguageCode, Record<string, string>>

export default translations
