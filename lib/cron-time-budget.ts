/**
 * Presupuesto de tiempo de una tarea programada (docs/377, punto L). Vercel corta la
 * función a los 60 s (`maxDuration`) y, si pasaba, los últimos pasos no corrían ni quedaba
 * registrada la corrida en /admin. Con este reloj, los pasos que ya no caben se saltan y se
 * anotan como fallidos ese día, y la corrida siempre se registra.
 */
export interface RunClock {
  hasTime(): boolean
  elapsedMs(): number
}

export function createRunClock(budgetMs: number, now: () => number = Date.now): RunClock {
  const start = now()
  return {
    hasTime: () => now() - start < budgetMs,
    elapsedMs: () => now() - start,
  }
}
