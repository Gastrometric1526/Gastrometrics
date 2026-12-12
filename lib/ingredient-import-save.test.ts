import { describe, expect, it, vi } from "vitest"
import { saveImported } from "./ingredient-import-save"

// docs/414: la ventana de importar esperaba al servidor antes de cerrarse. Sin precios que
// recalcular, la lista ya está en pantalla (caché) y el guardado sigue solo; si falla, avisa él.
describe("guardar lo importado", () => {
  it("sin precios que actualizar, no espera al servidor", async () => {
    const save = vi.fn(() => new Promise<void>(() => {}))
    const result = await Promise.race([saveImported(save, 0).then(() => "listo"), new Promise((r) => setTimeout(() => r("esperando"), 50))])
    expect(result).toBe("listo")
    expect(save).toHaveBeenCalledOnce()
  })
  it("con precios que actualizar, espera el guardado (el recálculo lee lo guardado)", async () => {
    let done = false
    const save = vi.fn(async () => { await new Promise((r) => setTimeout(r, 20)); done = true })
    await saveImported(save, 2)
    expect(done).toBe(true)
  })
  it("un error del guardado sin esperar no rompe nada", async () => {
    const save = vi.fn(() => Promise.reject(new Error("x")))
    await expect(saveImported(save, 0)).resolves.toBeUndefined()
  })
})
