import { describe, expect, it } from "vitest"
import { messageHistory, repliesSent, type HistoryChat, type HistoryTicket } from "./message-history"

const chats: HistoryChat[] = [
  { id: "c1", status: "closed", category: "ficha", createdAt: "2026-10-01T10:00:00Z", lastMessageAt: "2026-10-02T10:00:00Z", messages: [{ sender: "user", body: "hola", attachments: 0, at: "2026-10-01T10:00:00Z" }, { sender: "admin", body: "respuesta", attachments: 0, at: "2026-10-02T10:00:00Z" }] },
  { id: "c2", status: "waiting", category: "error", createdAt: "2026-12-01T10:00:00Z", lastMessageAt: "2026-12-01T10:00:00Z", messages: [{ sender: "user", body: "falla", attachments: 0, at: "2026-12-01T10:00:00Z" }] },
]
const tickets: HistoryTicket[] = [
  { type: "queja", message: "viejo", created_at: "2026-09-01T10:00:00Z", admin_reply: "lo vimos", replied_at: "2026-11-15T10:00:00Z" },
  { type: "bug", message: "sin respuesta", created_at: "2026-11-01T10:00:00Z", admin_reply: null },
]

describe("historial de mensajes de una cuenta (docs/370)", () => {
  it("junta chats y tickets, lo más reciente primero, por su último movimiento", () => {
    const h = messageHistory(chats, tickets)
    expect(h.map((i) => (i.kind === "chat" ? i.chat.id : i.ticket.message))).toEqual(["c2", "viejo", "sin respuesta", "c1"])
  })

  it("un ticket respondido se ordena por la fecha de la respuesta", () => {
    const h = messageHistory([], tickets)
    expect(h[0].at).toBe("2026-11-15T10:00:00Z")
  })

  it("cuenta las respuestas del dueño en chats y tickets", () => {
    expect(repliesSent(chats, tickets)).toBe(2)
    expect(repliesSent([], [])).toBe(0)
  })
})
