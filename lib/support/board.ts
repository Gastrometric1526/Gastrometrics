/**
 * Tablero de mensajes de /admin (docs/368, pedido del dueño: «un mix del B y C donde pueda ver
 * todos los chats, pero al estar en uno y marcarlo como resuelto podamos solo saltar al
 * siguiente»). Parte pura, cubierta por lib/support/board.test.ts.
 *
 * - Tres columnas: Sin responder (le toca al dueño, el más antiguo arriba: es una fila),
 *   Esperando a la persona (ya respondió) y Resueltos (los últimos 7 días). Esas dos, lo más
 *   reciente primero.
 * - Modo uno a uno: la fila empieza en la conversación tocada y sigue con las que esperan
 *   respuesta, de la más antigua a la más nueva. «Saltar», «Enviar y siguiente» y «Resuelto y
 *   siguiente» pasan a la siguiente que siga sin responder.
 */

export type BoardStatus = "waiting" | "answered" | "closed"

export interface BoardRow {
  id: string
  status: BoardStatus
  last_message_at: string
  waiting_since?: string | null
}

/** sessionStorage: conversación que hay que abrir al llegar al Chat desde la ficha de una cuenta (docs/370). */
export const ADMIN_OPEN_CHAT_KEY = "gm_admin_open_chat"

export type BoardColumn = "waiting" | "answered" | "closed"
export const BOARD_COLUMNS: BoardColumn[] = ["waiting", "answered", "closed"]

/** Cuánto tiempo se muestran las resueltas en el tablero. */
export const RESOLVED_WINDOW_MS = 7 * 24 * 60 * 60 * 1000

const time = (iso: string | null | undefined) => {
  const t = iso ? new Date(iso).getTime() : NaN
  return Number.isFinite(t) ? t : 0
}

/** Desde cuándo espera respuesta (la marca de la fila, o el último mensaje si no la hay). */
export function waitingSince(row: BoardRow): number {
  return time(row.waiting_since) || time(row.last_message_at)
}

/** Las conversaciones de cada columna, en su orden. */
export function boardColumns<T extends BoardRow>(rows: T[], now: number): Record<BoardColumn, T[]> {
  const waiting = rows.filter((r) => r.status === "waiting").sort((a, b) => waitingSince(a) - waitingSince(b) || a.id.localeCompare(b.id))
  const recentFirst = (a: T, b: T) => time(b.last_message_at) - time(a.last_message_at)
  const answered = rows.filter((r) => r.status === "answered").sort(recentFirst)
  const closed = rows.filter((r) => r.status === "closed" && now - time(r.last_message_at) <= RESOLVED_WINDOW_MS).sort(recentFirst)
  return { waiting, answered, closed }
}

/** La fila del modo uno a uno: la elegida primero y después las que esperan, en orden. */
export function focusQueue(rows: BoardRow[], startId?: string | null): string[] {
  const waiting = rows
    .filter((r) => r.status === "waiting")
    .sort((a, b) => waitingSince(a) - waitingSince(b) || a.id.localeCompare(b.id))
    .map((r) => r.id)
  if (!startId) return waiting
  return [startId, ...waiting.filter((id) => id !== startId)]
}

/**
 * La siguiente de la fila después de `currentId` que todavía esté sin responder (otra persona
 * del equipo pudo haberla respondido mientras tanto). null = no queda nada.
 */
export function nextInQueue(queue: string[], currentId: string, rows: BoardRow[]): string | null {
  const status = new Map(rows.map((r) => [r.id, r.status]))
  const from = queue.indexOf(currentId)
  for (let i = from + 1; i < queue.length; i++) {
    if (status.get(queue[i]) === "waiting") return queue[i]
  }
  return null
}

/** Nombre corto para la tarjeta: la parte del correo antes de la @. */
export function shortName(email: string | null | undefined, fallbackId: string): string {
  const local = (email ?? "").split("@")[0]
  return local || fallbackId.slice(0, 8)
}

/** Iniciales para el círculo de la tarjeta. */
export function initials(name: string): string {
  const parts = name.replace(/[._-]+/g, " ").trim().split(/\s+/).filter(Boolean)
  const letters = parts.length >= 2 ? parts[0][0] + parts[1][0] : (parts[0] ?? "?").slice(0, 2)
  return letters.toUpperCase()
}
