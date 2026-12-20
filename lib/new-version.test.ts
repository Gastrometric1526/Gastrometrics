import { beforeEach, describe, expect, it, vi } from "vitest"
import { isChunkError, MAX_RELOADS, RELOAD_KEY, RELOAD_WINDOW_MS, recoveryBootScript } from "@/lib/new-version"
import { RECOVERY_TEXTS } from "@/lib/new-version-texts"

/** Corre el script en una página simulada, con su propio reloj y almacenamiento. */
function page(store: Record<string, string> = {}, over: { online?: boolean; noStorage?: boolean; now?: number; language?: string } = {}) {
  const on: Record<string, ((e: unknown) => void)[]> = {}
  const timers: (() => void)[] = []
  const reload = vi.fn()
  const win: { __gmRecover?: () => string } = {}
  const storage = {
    getItem: (k: string) => { if (over.noStorage) throw new Error("bloqueado"); return store[k] ?? null },
    setItem: (k: string, v: string) => { store[k] = v },
  }
  new Function("window", "addEventListener", "document", "location", "navigator", "localStorage", "sessionStorage", "setTimeout", "Date", recoveryBootScript())(
    win, (n: string, f: (e: unknown) => void) => (on[n] ??= []).push(f), document, { origin: "https://x.test", reload },
    { onLine: over.online ?? true, language: over.language ?? "es" }, { getItem: () => null }, storage, (f: () => void) => timers.push(f), { now: () => over.now ?? 1_000_000 },
  )
  const fire = (n: string, e: unknown = {}) => (on[n] ?? []).forEach((f) => f(e))
  const fail = (src = "https://x.test/_next/static/chunks/1.js") => fire("error", { target: { tagName: "SCRIPT", src } })
  return { fire, fail, reload, win, run: () => timers.splice(0).forEach((f) => f()) }
}
const notice = () => document.querySelector("[data-gm-recovery]")

beforeEach(() => { document.querySelectorAll("[data-gm-recovery],[data-gm-error-screen]").forEach((e) => e.remove()) })

describe("un archivo de la app no carga", () => {
  it("si la persona no ha escrito nada, recarga sola una vez aunque fallen varios", () => {
    const p = page()
    p.fail(); p.fail(); p.run()
    expect(p.reload).toHaveBeenCalledTimes(1)
    expect(notice()).toBeNull()
  })
  it("si ya escribió, nunca recarga: avisa", () => {
    const p = page()
    p.fire("input"); p.fail(); p.run()
    expect(p.reload).not.toHaveBeenCalled()
    expect(notice()?.textContent).toContain(RECOVERY_TEXTS.es.title)
  })
  it("si empieza a escribir mientras espera para recargar, tampoco recarga", () => {
    const p = page()
    p.fail(); p.fire("input"); p.run()
    expect(p.reload).not.toHaveBeenCalled()
    expect(notice()).not.toBeNull()
  })
  it("no entra en un ciclo: después de 2 recargas muestra el aviso, y 2 minutos después vuelve a intentar", () => {
    const store: Record<string, string> = {}
    for (let i = 0; i < MAX_RELOADS; i++) { const p = page(store); p.fail(); p.run(); expect(p.reload).toHaveBeenCalledTimes(1) }
    const p = page(store)
    p.fail(); p.run()
    expect(p.reload).not.toHaveBeenCalled()
    expect(notice()).not.toBeNull()
    expect(JSON.parse(store[RELOAD_KEY]).n).toBe(MAX_RELOADS)
    const later = page(store, { now: 1_000_000 + RELOAD_WINDOW_MS + 1 })
    later.fail(); later.run()
    expect(later.reload).toHaveBeenCalledTimes(1)
  })
  it("si React quita el aviso lo vuelve a poner, salvo que ya esté la pantalla de error", () => {
    const p = page()
    p.fire("input"); p.fail()
    notice()!.remove()
    p.run()
    expect(notice()).not.toBeNull()
    notice()!.remove()
    const screen = document.createElement("div")
    screen.setAttribute("data-gm-error-screen", "")
    document.body.appendChild(screen)
    const q = page()
    q.fire("input"); q.fail(); q.run()
    expect(notice()).toBeNull()
  })
  it("sin conexión o sin almacenamiento no recarga: avisa, en el idioma del navegador", () => {
    for (const over of [{ online: false, language: "da-DK" }, { noStorage: true, language: "da-DK" }]) {
      notice()?.remove()
      const p = page({}, over)
      p.fail(); p.run()
      expect(p.reload).not.toHaveBeenCalled()
      expect(notice()?.textContent).toContain(RECOVERY_TEXTS.da.title)
    }
  })
  it("ignora lo que no es de la app: imágenes, otros sitios y errores de programación", () => {
    const p = page()
    p.fail("https://www.googletagmanager.com/gtag.js")
    p.fire("error", { target: { tagName: "IMG", src: "https://x.test/_next/static/a.png" } })
    p.fire("error", { target: { tagName: "LINK", rel: "preload", href: "https://x.test/_next/static/a.js" } })
    p.fire("error", { target: window, message: "x is not a function" })
    p.fire("unhandledrejection", { reason: new TypeError("Failed to fetch") })
    p.run()
    expect(p.reload).not.toHaveBeenCalled()
    expect(notice()).toBeNull()
  })
})

it("distingue un archivo que no cargó de un error de programación", () => {
  expect(isChunkError(Object.assign(new Error("Loading chunk 2366 failed."), { name: "ChunkLoadError" }))).toBe(true)
  expect(isChunkError(new Error("Loading CSS chunk 12 failed."))).toBe(true)
  expect(isChunkError(new TypeError("x is not a function"))).toBe(false)
  expect(isChunkError(null)).toBe(false)
})
