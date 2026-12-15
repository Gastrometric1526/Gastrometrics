/**
 * Cuadrícula de tarjetas pegadas, con divisores finos (gap-px sobre el color del borde), cuya
 * última fila SIEMPRE queda llena (pedido del dueño, docs/425): si sobra espacio, la última
 * tarjeta se estira. Antes, con una sola tarea en «Qué hacer hoy» se veían dos huecos grises.
 * Es flex con `grow`, así que lo que no se muestra (filtrado o `hidden`) no deja huecos.
 *
 * - `three`: una columna en el celular; desde sm, hasta 3 por fila.
 * - `two-three`: una columna en el celular; 2 desde md y 3 desde xl.
 */

import type { HTMLAttributes, ReactNode } from "react"
import { cn } from "@/lib/utils"

const LAYOUT = {
  three: "sm:[&>*]:basis-[calc((100%-3px)/3)]",
  "two-three": "md:[&>*]:basis-[calc((100%-2px)/2)] xl:[&>*]:basis-[calc((100%-3px)/3)]",
} as const

export function TileGrid({
  layout = "three",
  className,
  children,
  ...rest
}: { layout?: keyof typeof LAYOUT; children: ReactNode } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-filled-rows=""
      className={cn(
        "flex flex-wrap gap-px overflow-hidden rounded-lg border border-border bg-border [&>*]:min-w-0 [&>*]:grow [&>*]:basis-full",
        LAYOUT[layout],
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  )
}
