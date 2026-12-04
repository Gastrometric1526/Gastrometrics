/**
 * Historial de mensajes de una cuenta en su ficha de /admin (docs/370, pedido del dueño:
 * «haciendo clic sobre el perfil de un usuario ahí pueda yo también ver el historial de todos
 * los mensajes que he mandado»). Junta los chats de soporte y los tickets (/contacto y los que
 * se mandaban desde la app antes de docs/368), con la respuesta del dueño, lo más reciente primero.
 */

export interface HistoryChat {
  id: string
  status: string
  category: string
  page?: string | null
  createdAt: string
  lastMessageAt: string
  messages: { sender: string; body: string; attachments: number; at: string }[]
}

export interface HistoryTicket {
  id?: string
  type: string
  message: string
  status?: string
  created_at: string
  page?: string | null
  admin_reply?: string | null
  replied_at?: string | null
}

export type HistoryItem = { kind: "chat"; at: string; chat: HistoryChat } | { kind: "ticket"; at: string; ticket: HistoryTicket }

const time = (iso: string | null | undefined) => {
  const t = iso ? new Date(iso).getTime() : NaN
  return Number.isFinite(t) ? t : 0
}

/** Chats y tickets juntos; cada uno con la fecha de su último movimiento (mensaje o respuesta). */
export function messageHistory(chats: HistoryChat[], tickets: HistoryTicket[]): HistoryItem[] {
  const items: HistoryItem[] = [
    ...chats.map((chat) => ({ kind: "chat" as const, at: chat.lastMessageAt || chat.createdAt, chat })),
    ...tickets.map((ticket) => ({
      kind: "ticket" as const,
      at: time(ticket.replied_at) > time(ticket.created_at) ? (ticket.replied_at as string) : ticket.created_at,
      ticket,
    })),
  ]
  return items.sort((a, b) => time(b.at) - time(a.at))
}

/** Cuántos mensajes le mandó el dueño a esta persona (respuestas de chat y de tickets). */
export function repliesSent(chats: HistoryChat[], tickets: HistoryTicket[]): number {
  return chats.reduce((n, c) => n + c.messages.filter((m) => m.sender === "admin").length, 0) + tickets.filter((t) => (t.admin_reply ?? "").trim()).length
}
