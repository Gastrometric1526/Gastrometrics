import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import translations from "@/lib/i18n/all-translations"

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock("@/contexts/language-context", () => ({
  useLanguage: () => ({ language: "es", t: (key: string) => (translations.es as Record<string, string>)[key] ?? key }),
}))

import { RecipePhoto } from "./recipe-photo"

const es = translations.es as Record<string, string>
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

function render(props: Partial<React.ComponentProps<typeof RecipePhoto>> = {}) {
  const onUpload = vi.fn()
  const onRemove = vi.fn()
  act(() => {
    root.render(<RecipePhoto image="data:image/jpeg;base64,AAAA" name="Pizza" editable onUpload={onUpload} onRemove={onRemove} {...props} />)
  })
  return { onUpload, onRemove }
}

const byText = (text: string) => [...container.querySelectorAll("button, label")].find((el) => el.textContent?.trim() === text) as HTMLElement | undefined

// docs/372: con foto, en el celular no había cómo cambiarla ni quitarla (solo arrastrando).
describe("RecipePhoto", () => {
  it("con foto y en edición muestra Cambiar foto y Quitar foto", () => {
    render()
    expect(byText(es.ficha_tecnica_photo_change)).toBeTruthy()
    expect(byText(es.ficha_tecnica_photo_remove)).toBeTruthy()
  })

  it("Quitar foto llama a onRemove", () => {
    const { onRemove } = render()
    act(() => byText(es.ficha_tecnica_photo_remove)!.click())
    expect(onRemove).toHaveBeenCalledTimes(1)
  })

  it("Cambiar foto abre el selector de archivo", () => {
    render()
    const input = container.querySelector('input[type="file"][accept="image/*"]') as HTMLInputElement
    expect(input).toBeTruthy()
    const label = byText(es.ficha_tecnica_photo_change) as HTMLLabelElement
    expect(label.tagName).toBe("LABEL")
    expect(label.htmlFor).toBe(input.id)
  })

  it("sin edición no muestra botones", () => {
    render({ editable: false })
    expect(byText(es.ficha_tecnica_photo_change)).toBeUndefined()
    expect(byText(es.ficha_tecnica_photo_remove)).toBeUndefined()
    expect(container.querySelector('input[type="file"]')).toBeNull()
  })

  it("sin foto y en edición ofrece elegir un archivo", () => {
    render({ image: undefined })
    expect(byText(es.ficha_tecnica_select_file)).toBeTruthy()
    expect(byText(es.ficha_tecnica_photo_remove)).toBeUndefined()
  })
})
