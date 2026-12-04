/**
 * Nivel de merma de la identidad «Oficio de cocina» (docs/371): un punto con el color de estado y
 * la cifra, en vez de cajas amarillas, verdes y grises. Mismos escalones que `getMermaLevel`
 * (lib/merma-categories.ts): Baja ≤ 10 %, Media ≤ 25 %, Alta ≤ 40 %, Muy alta > 40 %.
 */

import { cn } from "@/lib/utils"

export function mermaDotClass(percentage: number): string {
  if (percentage <= 0) return "bg-muted-foreground/40"
  if (percentage <= 10) return "bg-success"
  if (percentage <= 25) return "bg-warning/60"
  if (percentage <= 40) return "bg-warning"
  return "bg-destructive"
}

export function MermaDot({ percentage, className }: { percentage: number; className?: string }) {
  return <span aria-hidden className={cn("inline-block h-2 w-2 shrink-0 rounded-full", mermaDotClass(percentage), className)} />
}

/** «● 21 %» con el nivel debajo (opcional). */
export function MermaPercent({ percentage, level }: { percentage: number; level?: string }) {
  return (
    <div className="text-left">
      <div className="inline-flex items-center gap-1.5 font-semibold tabular-nums">
        <MermaDot percentage={percentage} />
        {percentage}%
      </div>
      {level && <div className="text-xs text-muted-foreground">{level}</div>}
    </div>
  )
}
