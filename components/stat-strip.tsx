/**
 * Franja de cifras de la identidad «Oficio de cocina» (docs/371): las cifras de una pantalla en
 * una sola franja, con una línea de tinta arriba y divisores finos, como un libro de cuentas
 * (antes, tarjetas sueltas con un ícono de color cada una, parte del aspecto genérico).
 *
 * - Montos: pasar `<StatAmount value=… />` como `value` (docs/249: baja el tamaño según el
 *   ancho). `wide` deja la celda a todo el ancho en el celular (la del monto más largo).
 * - Costos: envolver el `StatStripItem` en `<CostOnly>` o filtrarlo con `useCanSeeCosts()`
 *   (docs/304), como antes con las tarjetas.
 * - En el celular: dos por fila; desde md, todas en una fila. La última fila siempre queda
 *   llena (docs/425): si sobra una cifra, se estira a todo el ancho. Es flex con `grow`, así
 *   que una cifra oculta (`hidden md:block`) tampoco deja hueco. Los divisores se corren 1 px
 *   hacia afuera y el borde de la franja los recorta, para que no quede una línea suelta.
 */

import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

export function StatStrip({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      data-filled-rows=""
      className={cn(
        "flex flex-wrap overflow-hidden border-t-2 border-foreground border-b border-b-border md:flex-nowrap",
        className,
      )}
    >
      {children}
    </div>
  )
}

export function StatStripItem({
  value,
  label,
  help,
  wide,
  tone,
  onClick,
  aside,
  sub,
  className,
}: {
  value: ReactNode
  label: ReactNode
  /** El «?» de CalcHelp (docs/322), al lado de la etiqueta. */
  help?: ReactNode
  /** A todo el ancho en el celular (docs/249). */
  wide?: boolean
  /** Color de estado para la cifra (nunca el del tema, docs/371). */
  tone?: "success" | "warning" | "destructive"
  /** Cifra que abre algo (p. ej. la lista de críticos): se vuelve botón. */
  onClick?: () => void
  /** Lo que va al lado de la cifra (una etiqueta, un porcentaje). */
  aside?: ReactNode
  /** Una línea más de contexto debajo de la etiqueta. */
  sub?: ReactNode
  className?: string
}) {
  const Tag = onClick ? "button" : "div"
  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      // container-type: StatAmount mide este ancho para achicar los montos largos (docs/249).
      className={cn(
        "-mb-px -mr-px min-w-0 grow basis-[calc(50%-1px)] border-b border-r border-border px-3 py-3 text-left [container-type:inline-size] md:mb-0 md:mr-0 md:basis-0 md:border-b-0 md:px-4 md:first:pl-0 md:last:border-r-0",
        wide && "basis-full md:basis-0",
        onClick && "transition-colors hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      <div className="flex items-baseline gap-2">
        <div
          className={cn(
            "min-w-0 text-2xl font-bold leading-tight tracking-tight text-foreground",
            tone === "success" && "text-success",
            tone === "warning" && "text-warning",
            tone === "destructive" && "text-destructive",
          )}
        >
          {value}
        </div>
        {aside && <div className="shrink-0 text-xs text-muted-foreground">{aside}</div>}
      </div>
      <div className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
        <span className="min-w-0">{label}</span>
        {help}
      </div>
      {sub && <div className="mt-0.5 text-xs text-muted-foreground/80">{sub}</div>}
    </Tag>
  )
}
