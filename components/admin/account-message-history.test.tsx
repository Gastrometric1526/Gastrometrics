import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import translations from "@/lib/i18n/all-translations"

// React 18: habilita act() fuera de testing-library.
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock("@/contexts/language-context", () => ({
  useLanguage: () => ({ language: "es", t: (key: string) => (translations.es as Record<string, string>)[key] ?? key }),
}))

import { AccountMessageHistory } from "./account-message-history"
import { ADMIN_OPEN_CHAT_KEY } from "@/lib/support/board"
import { ADMIN_GO_EVENT } from "@/lib/admin/open-account"

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

const chats = [
  {
    id: "c1",
    status: "closed",
    category: "ficha",
    createdAt: "2026-11-01T10:00:00Z",
    lastMessageAt: "2026-11-02T10:00:00Z",
    messages: [
      { sender: "user", body: "No me cuadra el precio", attachments: 0, at: "2026-11-01T10:00:00Z" },
      { sender: "admin", body: "Es la regla del precio que solo sube", attachments: 0, at: "2026-11-02T10:00:00Z" },
    ],
  },
]
const tickets = [
  { id: "t1", type: "queja", message: "Tarda en cargar", created_at: "2026-10-01T10:00:00Z", admin_reply: "Ya lo arreglamos", replied_at: "2026-10-03T10:00:00Z" },
  { id: "t2", type: "bug", message: "Se cierra solo", created_at: "2026-09-01T10:00:00Z", admin_reply: null },
]

describe("Mensajes con esta persona (docs/370)", () => {
  it("muestra chats y tickets, con la respuesta del dueño y lo que falta responder", () => {
    act(() => root.render(<AccountMessageHistory chats={chats} tickets={tickets} />))
    const text = container.textContent ?? ""
    expect(text).toContain("Mensajes con esta persona (3)")
    expect(text).toContain("1 chats, 2 tickets y 2 respuestas tuyas")
    expect(text).toContain("Tarda en cargar")
    expect(text).toContain("Ya lo arreglamos")
    expect(text).toContain("Sin respuesta tuya todavía.")
  })

  it("«Abrir en el chat» deja la conversación pendiente y va a Mensajes → Chat", () => {
    const go = vi.fn()
    window.addEventListener(ADMIN_GO_EVENT, go as EventListener)
    act(() => root.render(<AccountMessageHistory chats={chats} tickets={[]} />))
    const toggle = container.querySelector("button[aria-expanded]") as HTMLButtonElement
    act(() => toggle.click())
    expect(container.textContent).toContain("Es la regla del precio que solo sube")
    const open = Array.from(container.querySelectorAll("button")).find((b) => b.textContent === "Abrir en el chat") as HTMLButtonElement
    act(() => open.click())
    expect(window.sessionStorage.getItem(ADMIN_OPEN_CHAT_KEY)).toBe("c1")
    expect((go.mock.calls[0][0] as CustomEvent).detail).toEqual({ tab: "buzon", sub: "chat" })
    window.removeEventListener(ADMIN_GO_EVENT, go as EventListener)
  })

  it("sin mensajes lo dice", () => {
    act(() => root.render(<AccountMessageHistory chats={[]} tickets={[]} />))
    expect(container.textContent).toContain("Todavía no te ha escrito.")
  })
})
