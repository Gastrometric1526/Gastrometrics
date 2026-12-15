import { describe, expect, it } from "vitest"
import { acceptsFile, pickDropInput } from "./file-drop"

const file = (name: string, type: string) => new File(["x"], name, { type })

function input(attrs: Record<string, string> = {}): HTMLInputElement {
  const el = document.createElement("input")
  el.type = "file"
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  return el
}

describe("arrastrar y soltar archivos en cualquier importación (docs/421)", () => {
  it("accept: vacío acepta todo; por extensión, por tipo y con comodín", () => {
    expect(acceptsFile("", file("a.pdf", "application/pdf"))).toBe(true)
    expect(acceptsFile(".xlsx,.csv", file("Libro.XLSX", ""))).toBe(true)
    expect(acceptsFile(".xlsx,.csv", file("a.pdf", "application/pdf"))).toBe(false)
    expect(acceptsFile("image/*", file("foto.jpg", "image/jpeg"))).toBe(true)
    expect(acceptsFile("image/*,application/pdf", file("a.pdf", "application/pdf"))).toBe(true)
  })

  it("elige el primer selector que acepta el archivo, sin cámara ni deshabilitados", () => {
    const camera = input({ accept: "image/*", capture: "environment" })
    const off = input({ accept: "image/*" })
    off.disabled = true
    const sheets = input({ accept: ".xlsx" })
    const any = input()
    expect(pickDropInput([camera, off, sheets, any], file("foto.jpg", "image/jpeg"))).toBe(any)
    expect(pickDropInput([camera, sheets, any], file("l.xlsx", ""))).toBe(sheets)
  })

  it("el marcado como destino de soltar gana", () => {
    const a = input()
    const b = input({ "data-file-drop": "" })
    expect(pickDropInput([a, b], file("a.pdf", "application/pdf"))).toBe(b)
  })

  it("si ninguno lo acepta, ninguno", () => {
    expect(pickDropInput([input({ accept: "image/*" })], file("a.pdf", "application/pdf"))).toBeNull()
  })
})
