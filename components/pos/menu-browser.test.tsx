import { act } from "react"
import { createRoot } from "react-dom/client"
import { expect, it, vi } from "vitest"
import { MenuBrowser } from "./menu-browser"
import type { PosCarta, PosSellable } from "@/lib/pos-carta"

vi.mock("@/contexts/language-context", () => ({ useLanguage: () => ({ t: (k: string) => k, language: "es" }) }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const dish = (id: string, name: string, category: string): PosSellable => ({ key: id, sourceType: "recipe", refId: id, name, category, price: 100, cost: 30, classification: null })
const carta: PosCarta = { id: "recipes", name: "", kind: "recipes", items: [dish("a", "Sopa", "Entradas"), dish("b", "Pollo", "Fuertes"), dish("c", "Flan", "Postres")] }

async function mount(props: Partial<Parameters<typeof MenuBrowser>[0]> = {}) {
  const onAdd = vi.fn()
  const el = document.body.appendChild(document.createElement("div"))
  await act(async () => createRoot(el).render(<MenuBrowser cartas={[carta]} counts={new Map()} onAdd={onAdd} onOptions={() => {}} {...props} />))
  return { el, onAdd }
}
const click = (b: Element | null | undefined) => act(async () => (b as HTMLElement).click())
const names = (el: HTMLElement) => [...el.querySelectorAll("section button[aria-label^=pos_quick_add] .line-clamp-2")].map((b) => b.textContent)

// docs/456: favoritos y recientes son grupos de arriba; un agotado se ve marcado.
it("favoritos y recientes muestran solo esos platos, en su orden", async () => {
  const { el } = await mount({ favorites: ["recipe:c"], recent: ["recipe:b", "recipe:a"] })
  await click(el.querySelector("[data-testid=pos-favorites]"))
  expect(names(el)).toEqual(["Flan"])
  await click(el.querySelector("[data-testid=pos-recent]"))
  expect(names(el)).toEqual(["Pollo", "Sopa"])
})

it("sin favoritos ni recientes no aparecen sus botones", async () => {
  const { el } = await mount()
  expect(el.querySelector("[data-testid=pos-favorites]")).toBeNull()
  expect(el.querySelector("[data-testid=pos-recent]")).toBeNull()
})

it("un plato agotado hoy se ve marcado como agotado", async () => {
  const { el } = await mount({ soldOut: ["recipe:a"] })
  const out = el.querySelector("[data-sold-out]")
  expect(out?.textContent).toContain("Sopa")
  expect(out?.textContent).toContain("pos_quick_soldout")
  expect(el.querySelectorAll("[data-sold-out]")).toHaveLength(1)
})
