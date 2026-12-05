import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import translations from "@/lib/i18n/all-translations"

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock("@/contexts/language-context", () => ({
  useLanguage: () => ({ language: "es", t: (key: string) => (translations.es as Record<string, string>)[key] ?? key }),
}))

import { LandingHoursSaved } from "./landing-hours-saved"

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
  vi.unstubAllGlobals()
})

async function renderWith(body: unknown, ok = true) {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok, json: async () => body })))
  await act(async () => {
    root.render(<LandingHoursSaved />)
  })
  await act(async () => {})
}

// docs/372: la cifra pública sale solo con 10 respuestas reales o más (la ruta devuelve null antes).
describe("LandingHoursSaved", () => {
  it("con menos de 10 respuestas no pinta nada (ni un hueco)", async () => {
    await renderWith({ answers: 4, avgPerWeek: null })
    expect(container.innerHTML).toBe("")
  })

  it("con el promedio real dice cuántas horas y de cuántas respuestas sale", async () => {
    await renderWith({ answers: 12, avgPerWeek: 4.5 })
    expect(container.textContent).toContain("en promedio 4.5 h por semana (12 respuestas)")
  })

  it("si la ruta falla no pinta nada", async () => {
    await renderWith({}, false)
    expect(container.innerHTML).toBe("")
  })
})
