import { describe, expect, it, vi } from "vitest"
import { isMenuExportScopeCurrent } from "./menu-export-scope"

describe("ámbito de exportación de un menú", () => {
  it("permite la cuenta y el negocio que abrieron la ventana", async () => {
    expect(await isMenuExportScopeCurrent("u1", "b1", "b1", () => true, async () => "u1")).toBe(true)
  })

  it("rechaza un menú de otro negocio y una cuenta sin sesión sin leer la sesión otra vez", async () => {
    const session = vi.fn(async () => "u1")
    expect(await isMenuExportScopeCurrent("u1", "b2", "b1", () => true, session)).toBe(false)
    expect(await isMenuExportScopeCurrent(null, "main", "main", () => true, session)).toBe(false)
    expect(session).not.toHaveBeenCalled()
  })

  it("rechaza un cambio de cuenta aunque ambas usen el espacio principal", async () => {
    expect(await isMenuExportScopeCurrent("u1", "main", "main", () => true, async () => "u2")).toBe(false)
  })

  it("rechaza un cambio de ámbito mientras se consulta la sesión", async () => {
    let active = true
    let finish!: (accountId: string) => void
    const checking = isMenuExportScopeCurrent("u1", "b1", "b1", () => active, () => new Promise((resolve) => { finish = resolve }))
    active = false
    finish("u1")
    expect(await checking).toBe(false)
  })

  it("se bloquea si la comprobación de sesión falla", async () => {
    expect(await isMenuExportScopeCurrent("u1", "main", "main", () => true, async () => { throw new Error("session unavailable") })).toBe(false)
  })
})
