import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { ErrorScreen } from "@/components/error-screen"
import { RECOVERY_TEXTS } from "@/lib/new-version-texts"

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let box: HTMLElement
let root: Root
const show = (error: Error) => act(async () => root.render(<ErrorScreen error={error} />))
const chunkError = () => Object.assign(new Error("Loading chunk 1 failed."), { name: "ChunkLoadError" })

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {})
  box = document.body.appendChild(document.createElement("div"))
  root = createRoot(box)
})
afterEach(async () => {
  await act(async () => root.unmount())
  document.body.innerHTML = ""
  delete window.__gmRecover
  localStorage.clear()
})

it("un error de programación se explica en el idioma de la persona, sin recargar", async () => {
  localStorage.setItem("app_language", "fr")
  window.__gmRecover = vi.fn(() => "reload" as const)
  await show(new TypeError("x is not a function"))
  expect(box.textContent).toContain(RECOVERY_TEXTS.fr.errorTitle)
  expect(box.querySelector("button")?.textContent).toBe(RECOVERY_TEXTS.fr.reload)
  expect(window.__gmRecover).not.toHaveBeenCalled()
})
it("un archivo que no cargó se recupera solo", async () => {
  window.__gmRecover = vi.fn(() => "reload" as const)
  await show(chunkError())
  expect(window.__gmRecover).toHaveBeenCalled()
  expect(box.textContent).toBe("")
})
it("si ya no va a recargar, queda esta pantalla y se quita el aviso", async () => {
  localStorage.setItem("app_language", "es")
  const notice = document.body.appendChild(document.createElement("div"))
  notice.setAttribute("data-gm-recovery", "")
  window.__gmRecover = vi.fn(() => "notice" as const)
  await show(chunkError())
  expect(box.textContent).toContain(RECOVERY_TEXTS.es.title)
  expect(document.querySelector("[data-gm-recovery]")).toBeNull()
})
