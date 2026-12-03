"use client"

/**
 * Estado de las ventanas de invitación (docs/367). Todo vive en este navegador
 * (`gm_invites:<id>`), y lo que la persona apagó («No mostrar más», apagado automático y el
 * interruptor de Configuración) se copia a su cuenta (`user_metadata.gm_invites_off`) para que
 * valga en el celular y en la computadora.
 */

import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { EMPTY_INVITE_STATE, type InviteState } from "@/lib/invites"

export const INVITE_STATE_KEY = "gm_invites"
const key = (userId: string) => `${INVITE_STATE_KEY}:${userId}`

const record = (v: unknown): Record<string, number> =>
  v && typeof v === "object" ? Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, n]) => typeof n === "number")) as Record<string, number> : {}

export function parseInviteState(raw: string | null): InviteState {
  if (!raw) return EMPTY_INVITE_STATE
  try {
    const v = JSON.parse(raw)
    if (!v || typeof v !== "object") return EMPTY_INVITE_STATE
    return {
      lastShownAt: typeof v.lastShownAt === "number" ? v.lastShownAt : null,
      turn: typeof v.turn === "number" ? v.turn : 0,
      shown: record(v.shown),
      laters: record(v.laters),
      counts: record(v.counts),
      off: Array.isArray(v.off) ? v.off.filter((g: unknown): g is string => typeof g === "string") : [],
      allOff: v.allOff === true,
      offAt: typeof v.offAt === "number" ? v.offAt : undefined,
    }
  } catch {
    return EMPTY_INVITE_STATE
  }
}

/** Lo apagado guardado en la cuenta. */
export function parseInvitesOff(meta: unknown): { off: string[]; allOff: boolean; at: number } | null {
  if (!meta || typeof meta !== "object") return null
  const m = meta as { off?: unknown; allOff?: unknown; at?: unknown }
  return {
    off: Array.isArray(m.off) ? m.off.filter((g): g is string => typeof g === "string") : [],
    allOff: m.allOff === true,
    at: typeof m.at === "number" ? m.at : 0,
  }
}

/** Estado local unido con lo apagado en la cuenta (desde otro aparato): gana lo más reciente. */
export function mergeInvitesOff(state: InviteState, meta: unknown): InviteState {
  const remote = parseInvitesOff(meta)
  if (!remote || remote.at <= (state.offAt ?? 0)) return state
  return { ...state, off: remote.off, allOff: remote.allOff, offAt: remote.at }
}

/** Marca que lo apagado cambió ahora (antes de guardarlo y copiarlo a la cuenta). */
export function touchOff(state: InviteState, now = Date.now()): InviteState {
  return { ...state, offAt: now }
}

export function loadInviteState(userId: string, metaOff?: unknown): InviteState {
  let raw: string | null = null
  try {
    raw = window.localStorage.getItem(key(userId))
  } catch {
    raw = null
  }
  return mergeInvitesOff(parseInviteState(raw), metaOff)
}

export function saveInviteState(userId: string, state: InviteState): boolean {
  try {
    window.localStorage.setItem(key(userId), JSON.stringify(state))
    return true
  } catch {
    return false
  }
}

/** Copia lo apagado a la cuenta, solo si cambió. Nunca rompe la ventana si falla. */
export async function syncInvitesOff(state: InviteState, current: unknown): Promise<void> {
  const prev = parseInvitesOff(current)
  const next = { off: [...state.off].sort(), allOff: state.allOff, at: state.offAt ?? Date.now() }
  if (prev && prev.allOff === next.allOff && [...prev.off].sort().join("|") === next.off.join("|")) return
  try {
    await getSupabaseBrowserClient().auth.updateUser({ data: { gm_invites_off: next } })
  } catch {
    // queda en este navegador
  }
}
