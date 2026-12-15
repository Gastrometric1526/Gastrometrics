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

const removeButton = () => container.querySelector('[data-testid="recipe-photo-remove"]') as HTMLButtonElement | null

// docs/421 (pedido del dueño): con foto, solo una X en la esquina; sin foto, tocar el cuadro elige otra.
describe("RecipePhoto", () => {
  it("con foto y en edición solo hay una X para quitarla, sin «Cambiar foto»", () => {
    render()
    expect(removeButton()).toBeTruthy()
    expect(removeButton()!.getAttribute("aria-label")).toBe(es.ficha_tecnica_photo_remove)
    expect(byText(es.ficha_tecnica_photo_change)).toBeUndefined()
  })

  it("la X llama a onRemove", () => {
    const { onRemove } = render()
    act(() => removeButton()!.click())
    expect(onRemove).toHaveBeenCalledTimes(1)
  })

  it("sin foto, todo el cuadro abre el selector de imagen", () => {
    render({ image: undefined })
    const input = container.querySelector('input[type="file"][accept="image/*"]') as HTMLInputElement
    expect(input).toBeTruthy()
    const label = container.querySelector(`label[for="${input.id}"]`) as HTMLLabelElement
    expect(label?.textContent).toContain(es.ficha_tecnica_select_file)
    expect(removeButton()).toBeNull()
  })

  it("sin edición no hay X ni selector", () => {
    render({ editable: false })
    expect(removeButton()).toBeNull()
    expect(container.querySelector('input[type="file"]')).toBeNull()
  })
})
