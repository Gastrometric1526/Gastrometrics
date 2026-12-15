import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { highlightMissingField, MISSING_FIELD_CLASS } from "./field-highlight"

describe("lo que falta para guardar se marca y la pantalla va hasta ahí (docs/421)", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    document.body.innerHTML = `<div id="wrap"><label for="classification">Clasificación</label><button id="classification">Elige</button></div>`
    Element.prototype.scrollIntoView = vi.fn()
  })
  afterEach(() => vi.useRealTimers())

  it("baja hasta el campo, lo enfoca y lo marca un rato", () => {
    const el = document.getElementById("classification")!
    expect(highlightMissingField("#classification")).toBe(true)
    expect(el.scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "center" })
    expect(document.activeElement).toBe(el)
    expect(el.classList.contains(MISSING_FIELD_CLASS)).toBe(true)
    expect(el.getAttribute("aria-invalid")).toBe("true")
    vi.advanceTimersByTime(4000)
    expect(el.classList.contains(MISSING_FIELD_CLASS)).toBe(false)
    expect(el.hasAttribute("aria-invalid")).toBe(false)
  })

  it("si el campo no está, no falla", () => {
    expect(highlightMissingField("#nada")).toBe(false)
  })
})
