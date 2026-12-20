"use client"

import { Globe } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import { SUPPORTED_LANGUAGES, type LanguageCode } from "@/lib/i18n/translations"
import { cn } from "@/lib/utils"

/**
 * Idioma, siempre a la vista en el sitio y en las pantallas de cuenta (docs/452). Es una lista
 * del propio navegador, invisible sobre el globo: no pesa y en el celular abre la del teléfono.
 * Lo elegido sigue en el registro y en la app (LanguageContext lo guarda).
 */
export function PublicLanguageSelect({ className }: { className?: string }) {
  const { language, setLanguage, t } = useLanguage()
  return (
    <span className={cn("relative inline-flex h-11 min-w-11 items-center justify-center gap-1 rounded-md px-2 text-sm font-medium text-text-3 hover:bg-accent hover:text-foreground focus-within:ring-2 focus-within:ring-ring", className)}>
      <Globe className="h-4 w-4" aria-hidden="true" />
      <span aria-hidden="true">{language.toUpperCase()}</span>
      <select
        aria-label={t("public_language")}
        value={language}
        onChange={(e) => setLanguage(e.target.value as LanguageCode)}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0 text-base"
      >
        {SUPPORTED_LANGUAGES.map((l) => (
          <option key={l.code} value={l.code}>
            {l.name}
          </option>
        ))}
      </select>
    </span>
  )
}
