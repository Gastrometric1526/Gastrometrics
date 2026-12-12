/**
 * Correos que recibió una persona, para la Radiografía de /admin (docs/396): los automáticos que
 * registra la app (activación, valor, recordatorios) unidos con lo que dice el proveedor de cada
 * envío (asunto y estado: entregado, abierto, tocó, rebotado), más los avisos de cuenta que solo
 * conoce el proveedor (confirmar correo, cambio de plan, pago…). Puro: sin red.
 */

export type AppEmail = { kind: string; type: string; at: string }
export type ProviderEmail = { subject: string; at: string; status: string }
export type EmailClick = { campaign: string; at: string }

export type AccountEmailRow = {
  at: string
  /** activation | engagement | reengagement | account (solo en el proveedor). */
  kind: string
  type: string | null
  subject: string | null
  status: string | null
  clicked: boolean
}

/** Margen para reconocer el mismo envío en la app y en el proveedor. */
const MATCH_MS = 10 * 60 * 1000

export function mergeAccountEmails(app: AppEmail[], provider: ProviderEmail[], clicks: EmailClick[]): AccountEmailRow[] {
  const used = new Set<number>()
  const sortedApp = [...app].sort((a, b) => a.at.localeCompare(b.at))
  const rows: AccountEmailRow[] = sortedApp.map((e, i) => {
    const t = new Date(e.at).getTime()
    let best = -1
    let bestGap = Infinity
    provider.forEach((p, j) => {
      if (used.has(j)) return
      const gap = Math.abs(new Date(p.at).getTime() - t)
      if (gap <= MATCH_MS && gap < bestGap) {
        best = j
        bestGap = gap
      }
    })
    if (best >= 0) used.add(best)
    const match = best >= 0 ? provider[best] : null
    // Un clic de la misma campaña entre este envío y el siguiente del mismo tipo.
    const nextSame = sortedApp.slice(i + 1).find((n) => n.type === e.type)
    const clicked =
      match?.status === "clicked" ||
      clicks.some((c) => c.campaign.startsWith(e.type) && c.at >= e.at && (!nextSame || c.at < nextSame.at))
    return { at: e.at, kind: e.kind, type: e.type, subject: match?.subject ?? null, status: match?.status ?? null, clicked }
  })
  provider.forEach((p, j) => {
    if (!used.has(j)) rows.push({ at: p.at, kind: "account", type: null, subject: p.subject, status: p.status, clicked: p.status === "clicked" })
  })
  return rows.sort((a, b) => b.at.localeCompare(a.at))
}
