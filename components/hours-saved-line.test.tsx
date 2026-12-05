import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import translations from "@/lib/i18n/all-translations"

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock("@/contexts/language-context", () => ({
  useLanguage: () => ({ language: "es", t: (key: string) => (translations.es as Record<string, string>)[key] ?? key }),
}))

import { HoursSavedLine } from "./hours-saved-line"

let container: HTMLElement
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

const show = (data: React.ComponentProps<typeof HoursSavedLine>["data"]) => act(() => root.render(<HoursSavedLine data={data} />))

// docs/372: «Tu plan» dice cuántas horas lleva ahorradas según su propia respuesta.
describe("HoursSavedLine", () => {
  it("muestra la estimación con su fuente y la fecha día/mes/año", () => {
    show({ answer: "3_5", perWeek: 4, hours: 32, since: "2026-09-12T12:00:00Z" })
    const text = container.textContent ?? ""
    expect(text).toContain("4 h por semana")
    expect(text).toContain("32 h")
    expect(text).toContain("12/09/2026")
  })

  it("sin respuesta no muestra nada", () => {
    show({ answer: null, perWeek: null, hours: null, since: null })
    expect(container.textContent).toBe("")
  })

  it("con «nada aún» o 0 horas no muestra «0 h ahorradas»", () => {
    show({ answer: "none", perWeek: 0, hours: null, since: "2026-09-12T12:00:00Z" })
    expect(container.textContent).toBe("")
    show({ answer: "1_2", perWeek: 1.5, hours: 0, since: "2026-12-01T12:00:00Z" })
    expect(container.textContent).toBe("")
  })
})
