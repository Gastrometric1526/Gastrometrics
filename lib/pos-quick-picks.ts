/**
 * Favoritos, agotados y recientes del POS (docs/456). Puro.
 *
 * - Favoritos y agotados viven en la configuración del POS del negocio: los ven todos los
 *   aparatos. «Agotado» vale solo el día en que se marcó (día local) y al día siguiente el plato
 *   vuelve a venderse solo.
 * - Recientes son de cada aparato (lo último que se anotó ahí).
 */
import { toIsoDate } from "@/lib/date-format"
import type { PosConfig } from "@/types/pos"

export const MAX_RECENT = 8

export const sellableKey = (s: { sourceType: string; refId: string }) => `${s.sourceType}:${s.refId}`

export const isFavorite = (config: PosConfig, key: string) => (config.favorites ?? []).includes(key)

export function toggleFavorite(config: PosConfig, key: string, now = new Date()): PosConfig {
  const list = config.favorites ?? []
  return { ...config, favorites: list.includes(key) ? list.filter((k) => k !== key) : [...list, key], updatedAt: now.toISOString() }
}

export const isSoldOut = (config: PosConfig, key: string, now = new Date()) => config.soldOut?.[key] === toIsoDate(now)

export function toggleSoldOut(config: PosConfig, key: string, now = new Date()): PosConfig {
  const today = toIsoDate(now)
  // Solo quedan los de hoy: lo de días pasados ya no cuenta.
  const soldOut = Object.fromEntries(Object.entries(config.soldOut ?? {}).filter(([, day]) => day === today))
  if (soldOut[key]) delete soldOut[key]
  else soldOut[key] = today
  return { ...config, soldOut, updatedAt: now.toISOString() }
}

export function pushRecent(list: readonly string[], key: string): string[] {
  return [key, ...list.filter((k) => k !== key)].slice(0, MAX_RECENT)
}
