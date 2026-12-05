import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import translations from "@/lib/i18n/all-translations"

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock("@/contexts/language-context", () => ({
  useLanguage: () => ({ language: "es", t: (key: string) => (translations.es as Record<string, string>)[key] ?? key }),
}))

import { LandingTimeCalculator, CURRENCY_BY_LANGUAGE } from "./landing-time-calculator"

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

function type(id: string, value: string) {
  const input = container.querySelector<HTMLInputElement>(`#${id}`)!
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!
  act(() => {
    setter.call(input, value)
    input.dispatchEvent(new Event("input", { bubbles: true }))
  })
}

// docs/372: la portada no promete horas; la persona pone sus números.
describe("LandingTimeCalculator", () => {
  it("con los números de ejemplo (40 recetas, 8 cambios, 6 min) da 8 h y 10 fichas", () => {
    act(() => root.render(<LandingTimeCalculator />))
    const text = container.textContent ?? ""
    expect(text).toContain("≈ 8 h")
    expect(text).toContain("10 fichas por cada cambio de precio")
    expect(text).toContain("no cuenta el tiempo de contar inventario")
  })

  it("el valor en dinero sale solo cuando se escribe lo que vale la hora, con la moneda del idioma", () => {
    act(() => root.render(<LandingTimeCalculator />))
    expect(container.textContent).not.toContain("al mes de tu tiempo")
    type("time-hourly", "120")
    expect(container.textContent).toContain("≈ L 960 al mes de tu tiempo")
  })

  it("cambiar la suposición de fichas por insumo cambia el resultado", () => {
    act(() => root.render(<LandingTimeCalculator />))
    type("time-share", "50")
    expect(container.textContent).toContain("≈ 16 h")
  })

  it("propone una moneda para cada uno de los 6 idiomas", () => {
    expect(Object.keys(CURRENCY_BY_LANGUAGE).sort()).toEqual(["da", "en", "es", "fr", "pt", "zh"])
  })
})
