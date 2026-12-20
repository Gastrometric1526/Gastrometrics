/** Seguimiento de cada cuenta en /admin (docs/451, migración 0052). Parte pura, probada en crm.test.ts. */

export const CRM_STAGES = ["new", "to_contact", "contacted", "demo_scheduled", "demo_done", "trial", "interested", "paid", "not_interested"] as const
export type CrmStage = (typeof CRM_STAGES)[number]
export const CRM_NOTES_MAX = 4000

export interface CrmEntry {
  accountId: string
  stage: CrmStage
  notes: string
  /** AAAA-MM-DD del próximo paso. */
  nextAt: string | null
  updatedBy: string | null
  updatedAt: string
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Lo que llega del panel, revisado. null = no se guarda nada. */
export function parseCrmInput(body: unknown): { accountId: string; stage: CrmStage; notes: string; nextAt: string | null } | null {
  const b = body as Record<string, unknown> | null
  if (!b || typeof b.accountId !== "string" || !UUID.test(b.accountId)) return null
  if (!CRM_STAGES.includes(b.stage as CrmStage)) return null
  const notes = typeof b.notes === "string" ? b.notes.trim() : ""
  if (notes.length > CRM_NOTES_MAX) return null
  const nextAt = typeof b.nextAt === "string" && b.nextAt ? b.nextAt : null
  if (nextAt && (!/^\d{4}-\d{2}-\d{2}$/.test(nextAt) || Number.isNaN(Date.parse(nextAt)))) return null
  return { accountId: b.accountId, stage: b.stage as CrmStage, notes, nextAt }
}

/** Próximos pasos de hoy o atrasados, el más viejo primero. */
export function dueCrm(entries: CrmEntry[], today: string): CrmEntry[] {
  return entries.filter((e) => e.nextAt && e.nextAt <= today && e.stage !== "paid" && e.stage !== "not_interested").sort((a, b) => a.nextAt!.localeCompare(b.nextAt!))
}
