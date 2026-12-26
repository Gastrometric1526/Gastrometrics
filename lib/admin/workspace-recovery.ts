// Shared safe wire type: never include snapshot payload or customer records.
export type RecoveryState = "none" | "available" | "expired" | "restored" | "conflict" | "unavailable"
export type WorkspaceRecoveryStatus = {
  accountId: string
  serverNow: string
  state: RecoveryState
  point: { id: string; createdAt: string; expiresAt: string; settingsWipeConfirmedAt: string; restoredAt: string | null; restoredByAdmin: string | null } | null
  accountDeletion: { requestedAt: string; purgeAt: string } | null
  restoreEnabled: boolean
}
export const isRecoveryUuid = (v: unknown): v is string =>
  typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)

const isDate = (v: unknown): v is string => typeof v === "string" && Number.isFinite(Date.parse(v))
const states = ["none", "available", "expired", "restored", "conflict"] as const
export function normalizeWorkspaceRecovery(raw: unknown, accountId: string, restoreEnabled: boolean): WorkspaceRecoveryStatus | null {
  const d = raw as Record<string, unknown> | null
  if (!d || d.accountId !== accountId || !isDate(d.serverNow) || !states.includes(d.state as typeof states[number])) return null
  const p = d.point as Record<string, unknown> | null
  const a = d.accountDeletion as Record<string, unknown> | null
  if (d.state === "none" ? p !== null : !p || !isRecoveryUuid(p.id) || !isDate(p.createdAt) || !isDate(p.expiresAt) ||
      Date.parse(p.createdAt) >= Date.parse(p.expiresAt) ||
      Date.parse(p.createdAt) > Date.parse(d.serverNow) || !isDate(p.settingsWipeConfirmedAt) ||
      Date.parse(p.settingsWipeConfirmedAt) < Date.parse(p.createdAt) ||
      Date.parse(p.settingsWipeConfirmedAt) >= Date.parse(p.expiresAt) ||
      Date.parse(p.settingsWipeConfirmedAt) > Date.parse(d.serverNow) ||
      (p.restoredAt !== null && !isDate(p.restoredAt)) ||
      (p.restoredByAdmin !== null && typeof p.restoredByAdmin !== "string")) return null
  if (a !== null && (!a || !isDate(a.requestedAt) || !isDate(a.purgeAt) || Date.parse(a.requestedAt) >= Date.parse(a.purgeAt))) return null
  if (p && ((d.state === "restored") !== (p.restoredAt !== null) ||
    (d.state === "expired" && Date.parse(p.expiresAt as string) > Date.parse(d.serverNow)) ||
    ((d.state === "available" || d.state === "conflict") && Date.parse(p.expiresAt as string) <= Date.parse(d.serverNow)))) return null
  if (d.state === "available" && a !== null) return null
  // Explicit allowlist prevents accidental transmission of payloads from malformed RPCs.
  return {
    accountId, serverNow: d.serverNow, state: d.state as RecoveryState, restoreEnabled: restoreEnabled && d.state === "available",
    point: p === null ? null : { id: p.id as string, createdAt: p.createdAt as string, expiresAt: p.expiresAt as string,
      settingsWipeConfirmedAt: p.settingsWipeConfirmedAt as string, restoredAt: p.restoredAt as string | null, restoredByAdmin: p.restoredByAdmin as string | null },
    accountDeletion: a === null ? null : { requestedAt: a.requestedAt as string, purgeAt: a.purgeAt as string },
  }
}

export function remainingRecoveryTime(expiresAt: string, estimatedServerNow: number) {
  const minutes = Math.max(0, Math.ceil((Date.parse(expiresAt) - estimatedServerNow) / 60_000))
  return { days: Math.floor(minutes / 1440), hours: Math.floor(minutes % 1440 / 60), minutes: minutes % 60 }
}
