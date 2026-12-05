import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import translations from "@/lib/i18n/all-translations"

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock("@/contexts/language-context", () => ({
  useLanguage: () => ({ language: "es", t: (key: string) => (translations.es as Record<string, string>)[key] ?? key }),
}))

import { LandingStage } from "./landing-stage"

let container: HTMLElement
let root: Root
beforeEach(() => {
  window.matchMedia ??= ((q: string) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

// docs/372, revisión final: accesibilidad del escenario fijo.
describe("LandingStage", () => {
  it("no anuncia el escenario al lector de pantalla en cada scroll", () => {
    act(() => root.render(<LandingStage />))
    expect(container.querySelector("[aria-live]")).toBeNull()
  })

  it("las paradas inactivas no se atenúan bajo el contraste mínimo", () => {
    act(() => root.render(<LandingStage />))
    const dimmed = container.innerHTML.match(/lg:opacity-(\d+)/g) ?? []
    for (const c of dimmed) expect(Number(c.split("-")[1])).toBeGreaterThanOrEqual(70)
    expect(container.innerHTML).not.toContain("lg:opacity-45")
  })
})
