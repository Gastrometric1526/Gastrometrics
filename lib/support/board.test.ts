import { describe, expect, it } from "vitest"
import { boardColumns, focusQueue, initials, nextInQueue, shortName, type BoardRow } from "./board"

const NOW = new Date("2026-12-03T12:00:00Z").getTime()
const rows: BoardRow[] = [
  { id: "a", status: "waiting", last_message_at: "2026-12-03T11:00:00Z", waiting_since: "2026-12-03T09:00:00Z" },
  { id: "b", status: "waiting", last_message_at: "2026-12-03T10:00:00Z", waiting_since: "2026-12-03T08:00:00Z" },
  { id: "c", status: "answered", last_message_at: "2026-12-02T10:00:00Z" },
  { id: "d", status: "answered", last_message_at: "2026-12-03T10:00:00Z" },
  { id: "e", status: "closed", last_message_at: "2026-12-01T10:00:00Z" },
  { id: "f", status: "closed", last_message_at: "2026-11-20T10:00:00Z" },
  { id: "g", status: "waiting", last_message_at: "2026-12-03T07:00:00Z", waiting_since: null },
]

describe("tablero de mensajes de /admin (docs/368)", () => {
  it("sin responder: la más antigua arriba, por desde cuándo espera", () => {
    expect(boardColumns(rows, NOW).waiting.map((r) => r.id)).toEqual(["g", "b", "a"])
  })

  it("esperando a la persona y resueltos: lo más reciente primero; resueltos solo de 7 días", () => {
    const cols = boardColumns(rows, NOW)
    expect(cols.answered.map((r) => r.id)).toEqual(["d", "c"])
    expect(cols.closed.map((r) => r.id)).toEqual(["e"])
  })

  it("la fila del uno a uno empieza en la tocada y sigue con las que esperan", () => {
    expect(focusQueue(rows)).toEqual(["g", "b", "a"])
    expect(focusQueue(rows, "a")).toEqual(["a", "g", "b"])
    expect(focusQueue(rows, "c")).toEqual(["c", "g", "b", "a"])
  })

  it("«siguiente» salta las que ya no esperan respuesta y termina en null", () => {
    const queue = focusQueue(rows)
    const after = rows.map((r) => (r.id === "b" ? { ...r, status: "answered" as const } : r))
    expect(nextInQueue(queue, "g", after)).toBe("a")
    expect(nextInQueue(queue, "a", after)).toBeNull()
  })

  it("nombre corto e iniciales de la tarjeta", () => {
    expect(shortName("maria.rojas@correo.com", "123")).toBe("maria.rojas")
    expect(shortName(null, "12345678-aaaa")).toBe("12345678")
    expect(initials("maria.rojas")).toBe("MR")
    expect(initials("carlos")).toBe("CA")
  })
})
