"use client"

/**
 * «?» en un círculo junto a un título (docs/432, pedido del dueño): guarda la explicación que
 * antes ocupaba un párrafo en la pantalla. Se toca (o se llega con el teclado) y se abre al lado.
 * Para explicar un cálculo con sus cifras, usar `CalcHelp`. Lo que la persona necesita leer para
 * no equivocarse (un error, un aviso, lo que va a borrar) no va aquí: se queda a la vista.
 */

import type { ReactNode } from "react"
import { CircleHelp } from "lucide-react"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { useLanguage } from "@/contexts/language-context"
import { cn } from "@/lib/utils"

export function InfoHint({ about, children, className }: { /** De qué trata, para lectores de pantalla. */ about: string; children: ReactNode; className?: string }) {
  const { t } = useLanguage()
  const label = t("info_hint_label").replace("{about}", about)
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          title={label}
          data-info-hint
          className={cn(
            // Se ve de 16 px pero se toca en 36 px, sin separar el renglón.
            "relative inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full align-middle text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring before:absolute before:-inset-2 before:content-['']",
            className,
          )}
        >
          <CircleHelp className="h-4 w-4" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={12} className="w-72 max-w-[calc(100vw-24px)] space-y-2 text-sm font-normal leading-relaxed text-foreground">
        {children}
      </PopoverContent>
    </Popover>
  )
}
