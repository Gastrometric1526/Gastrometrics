/**
 * «Qué hacer hoy» del Dashboard (docs/423, pedido del dueño): solo lo que de verdad hay que
 * hacer. Lo que ya está bien («0 ingredientes sin precio») y lo solo informativo no salen.
 * Lo crítico primero; si no queda nada, la sección no se muestra.
 */
export type ActionTone = "critical" | "warn" | "info" | "ok"

export function pendingActions<T extends { tone: ActionTone }>(actions: T[]): T[] {
  const order = { critical: 0, warn: 1 } as Record<ActionTone, number>
  return actions
    .map((a, i) => ({ a, i }))
    .filter(({ a }) => a.tone === "critical" || a.tone === "warn")
    .sort((x, y) => order[x.a.tone] - order[y.a.tone] || x.i - y.i)
    .map(({ a }) => a)
}
