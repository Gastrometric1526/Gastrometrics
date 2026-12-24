import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/contexts/language-context", () => ({ useLanguage: () => ({ language: "es", t: (key: string) => key }) }))

import { MenuPdfExportDialog } from "./menu-pdf-export-dialog"

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLElement
let root: Root
beforeEach(() => {
  localStorage.clear()
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  localStorage.clear()
})

const dialog = () => document.querySelector<HTMLElement>('[data-testid="menu-pdf-export-dialog"]')!
const radio = (type: "cliente" | "interno") => dialog().querySelector<HTMLButtonElement>(`[role="radio"][id$="-${type}"]`)!
const button = (label: string) => Array.from(dialog().querySelectorAll<HTMLButtonElement>("button")).find((b) => b.textContent === label)!
const click = async (target: HTMLButtonElement) => {
  await act(async () => { target.click() })
}

describe("Exportación unificada de menús", () => {
  it("abre una única ventana, elige cliente por defecto y permite descargar ambas copias sin volver al menú", async () => {
    const onExport = vi.fn(async () => {})
    const onClose = vi.fn()
    act(() => root.render(<MenuPdfExportDialog menuName="Cena especial" canExport canExportInternal onClose={onClose} onExport={onExport} />))
    expect(dialog().textContent).toContain("Cena especial")
    expect(radio("cliente").getAttribute("aria-checked")).toBe("true")
    expect(radio("interno").getAttribute("aria-checked")).toBe("false")
    expect(dialog().textContent).toContain("dish_labels_export_title")
    const icons = Array.from(dialog().querySelectorAll<HTMLButtonElement>('[role="radio"]')).find((b) => b.textContent === "dish_labels_mode_icons")!
    await click(icons)
    await click(button("dish_labels_download"))
    expect(onExport).toHaveBeenLastCalledWith("cliente", "icons")
    expect(onClose).not.toHaveBeenCalled()
    await click(radio("interno"))
    expect(radio("interno").getAttribute("aria-checked")).toBe("true")
    expect(dialog().textContent).not.toContain("dish_labels_export_title")
    await click(button("dish_labels_download"))
    expect(onExport).toHaveBeenLastCalledWith("interno", "icons")
    expect(onExport).toHaveBeenCalledTimes(2)
    expect(onClose).not.toHaveBeenCalled()
    await click(button("common_close"))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it("deja la copia interna bloqueada para quien solo tiene acceso a la carta de cliente", async () => {
    const onExport = vi.fn(async () => {})
    act(() => root.render(<MenuPdfExportDialog menuName="Menú" canExport canExportInternal={false} onClose={() => {}} onExport={onExport} />))
    expect(radio("interno").disabled).toBe(true)
    expect(dialog().textContent).toContain("pdf_not_allowed_title")
    await click(radio("interno"))
    await click(button("dish_labels_download"))
    expect(onExport).toHaveBeenCalledOnce()
    expect(onExport).toHaveBeenCalledWith("cliente", "both")
  })

  it("vuelve a la carta cliente si se revoca el permiso interno con el diálogo abierto", async () => {
    const onExport = vi.fn(async () => {})
    const onClose = vi.fn()
    const render = (canExportInternal: boolean) => act(() => root.render(<MenuPdfExportDialog menuName="Menú" canExport canExportInternal={canExportInternal} onClose={onClose} onExport={onExport} />))
    render(true)
    await click(radio("interno"))
    expect(radio("interno").getAttribute("aria-checked")).toBe("true")
    render(false)
    expect(radio("cliente").getAttribute("aria-checked")).toBe("true")
    expect(radio("interno").disabled).toBe(true)
    await click(button("dish_labels_download"))
    expect(onExport).toHaveBeenCalledExactlyOnceWith("cliente", "both")
  })

  it("no ofrece descarga a quien pierde el acceso al PDF de menú", () => {
    const onExport = vi.fn(async () => {})
    act(() => root.render(<MenuPdfExportDialog menuName="Menú" canExport={false} canExportInternal onClose={() => {}} onExport={onExport} />))
    expect(dialog().textContent).toContain("pdf_not_allowed_title")
    expect(button("dish_labels_download")).toBeUndefined()
    expect(onExport).not.toHaveBeenCalled()
  })

  it("deshabilita la descarga y el cierre durante una generación, evitando descargas repetidas", async () => {
    let finish!: () => void
    const onExport = vi.fn(() => new Promise<void>((resolve) => { finish = resolve }))
    const onClose = vi.fn()
    act(() => root.render(<MenuPdfExportDialog menuName="Menú" canExport canExportInternal onClose={onClose} onExport={onExport} />))
    act(() => button("dish_labels_download").click())
    expect(button("pdfexport_generating").disabled).toBe(true)
    expect(button("common_close").disabled).toBe(true)
    act(() => { button("pdfexport_generating").click(); button("common_close").click() })
    expect(onExport).toHaveBeenCalledTimes(1)
    expect(onClose).not.toHaveBeenCalled()
    await act(async () => { finish() })
    expect(button("dish_labels_download").disabled).toBe(false)
  })
})
