/**
 * docs/409: la vista de página se anota con el idioma que la persona de verdad ve. Antes, la
 * primera vista de cada visita salía en «es» (el idioma provisional) porque se mandaba antes de
 * detectar el idioma del navegador o leer el guardado.
 */
import { describe, expect, it } from "vitest"
import { shouldSendPageView } from "@/components/analytics-tracker"

describe("vista de página con el idioma ya detectado (docs/409)", () => {
  it("no manda nada mientras el idioma es el provisional", () => {
    expect(shouldSendPageView("/planes", false, null)).toBe(false)
  })

  it("manda la primera vista en cuanto el idioma está listo", () => {
    expect(shouldSendPageView("/planes", true, null)).toBe(true)
  })

  it("no repite la vista de la misma página cuando cambia el idioma", () => {
    expect(shouldSendPageView("/planes", true, "/planes")).toBe(false)
  })

  it("manda la vista de cada página nueva", () => {
    expect(shouldSendPageView("/para/catering", true, "/planes")).toBe(true)
  })

  it("nunca manda nada de /admin", () => {
    expect(shouldSendPageView("/admin", true, null)).toBe(false)
  })
})
