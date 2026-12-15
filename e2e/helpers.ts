import { expect, type Page } from "@playwright/test"

/** Errores de consola que no son de la app (scripts de terceros que no cargan en local). */
const IGNORED_CONSOLE = [/_vercel\/(insights|speed-insights)/i, /Failed to load resource/i, /favicon/i]

/** Junta los errores de la página y de la consola mientras corre la prueba. */
export function collectPageErrors(page: Page): string[] {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`))
  page.on("console", (message) => {
    if (message.type() !== "error") return
    const text = message.text()
    if (IGNORED_CONSOLE.some((re) => re.test(text))) return
    // Con las llaves de relleno no hay backend: que sus llamadas fallen es lo esperado.
    if (text.includes(PLACEHOLDER_SUPABASE_URL)) return
    errors.push(`console: ${text}`)
  })
  return errors
}

/**
 * Nada se sale del ancho de la pantalla (docs/310, docs/352: medir a 360 px). Devuelve los
 * elementos visibles que pasan del borde derecho, para que el error diga cuál es.
 */
export async function expectNoHorizontalOverflow(page: Page) {
  const report = await page.evaluate(() => {
    const width = document.documentElement.clientWidth
    const scroll = document.documentElement.scrollWidth
    const offenders: string[] = []
    if (scroll > width + 1) {
      for (const el of Array.from(document.body.querySelectorAll<HTMLElement>("*"))) {
        const rect = el.getBoundingClientRect()
        if (rect.width === 0 || rect.height === 0) continue
        if (rect.right <= width + 1) continue
        // Un hijo de algo con desplazamiento propio (tablas, carruseles) no cuenta.
        let parent = el.parentElement
        let scrolls = false
        while (parent && parent !== document.body) {
          const style = getComputedStyle(parent)
          if (/(auto|scroll|hidden|clip)/.test(style.overflowX)) {
            scrolls = true
            break
          }
          parent = parent.parentElement
        }
        if (scrolls) continue
        const id = el.id ? `#${el.id}` : ""
        const cls = typeof el.className === "string" ? `.${el.className.trim().split(/\s+/).slice(0, 3).join(".")}` : ""
        offenders.push(`${el.tagName.toLowerCase()}${id}${cls} (borde derecho ${Math.round(rect.right)} px)`)
        if (offenders.length >= 5) break
      }
    }
    return { width, scroll, offenders }
  })
  expect(report.offenders, `La página mide ${report.scroll} px en una pantalla de ${report.width} px`).toEqual([])
  expect(report.scroll).toBeLessThanOrEqual(report.width + 1)
}

/**
 * Revisión visual completa (docs/363): además de lo que se sale del ancho, textos cortados y
 * controles (botones, enlaces, campos, casillas) montados uno sobre otro. `scope`: un selector
 * para revisar solo esa parte (por ejemplo, la ventana abierta). Ignora lo que no se ve de verdad:
 * texto para lectores de pantalla (`sr-only`), lo recortado dentro de una zona que se desplaza
 * o que esconde lo que sobra (barras de progreso, listas con scroll) y lo que flota a propósito
 * fuera de la ventana revisada (tutoriales, avisos fijos).
 */
export async function expectCleanLayout(page: Page, scope?: string) {
  const report = await page.evaluate((sel) => {
    const root = (sel ? [...document.querySelectorAll(sel)].pop() : document.body) as HTMLElement | undefined
    if (!root) return { error: `no encontré ${sel}`, sale: [], corta: [], monta: [] }
    const W = document.documentElement.clientWidth
    const box = sel ? root.getBoundingClientRect() : { left: 0, right: W }
    const cls = (e: Element) => (typeof (e as HTMLElement).className === "string" ? (e as HTMLElement).className : "")
    const vis = (e: Element) => {
      const r = e.getBoundingClientRect()
      const s = getComputedStyle(e)
      return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && !/sr-only/.test(cls(e))
    }
    const label = (e: Element) => `${e.tagName.toLowerCase()} «${(e.getAttribute("aria-label") || e.textContent || "").trim().replace(/\s+/g, " ").slice(0, 40)}»${e.closest("[data-tour]") ? ` [${e.closest("[data-tour]")!.getAttribute("data-tour")}]` : ""}`
    // ¿Lo recorta (o lo deja desplazar) algún contenedor entre el elemento y la raíz revisada?
    const clipped = (e: Element, axis: "x" | "y") => {
      for (let p = e.parentElement; p && p !== root; p = p.parentElement) {
        const s = getComputedStyle(p)
        if (/(auto|scroll|hidden|clip)/.test(axis === "x" ? s.overflowX : s.overflowY)) return true
      }
      return false
    }
    const floating = (e: Element) => {
      for (let p: Element | null = e; p && p !== root; p = p.parentElement) if (getComputedStyle(p).position === "fixed") return true
      return false
    }
    const all = [...root.querySelectorAll("*")].filter(vis)
    const sale: string[] = []
    const corta: string[] = []
    const monta: string[] = []
    for (const e of all) {
      const r = e.getBoundingClientRect()
      if ((r.right > box.right + 1 || r.left < box.left - 1) && !clipped(e, "x") && (sel || !floating(e))) sale.push(`${label(e)} ${Math.round(r.left)}–${Math.round(r.right)}`)
    }
    for (const e of all) {
      if (e.children.length > 3) continue
      const s = getComputedStyle(e)
      if (!/(hidden|clip)/.test(s.overflowX) || s.textOverflow === "ellipsis" || /truncate|line-clamp/.test(cls(e))) continue
      if (e.scrollWidth > e.clientWidth + 2 && (e.textContent || "").trim()) corta.push(`${label(e)} ${e.scrollWidth}/${e.clientWidth}`)
    }
    const ctrls = all.filter((e) => e.matches("button,a[href],input,select,textarea,[role=checkbox],[role=switch],[role=radio]") && !e.closest("[aria-hidden=true]") && (sel || !floating(e)))
    for (let i = 0; i < ctrls.length; i++) {
      for (let j = i + 1; j < ctrls.length; j++) {
        const a = ctrls[i]
        const b = ctrls[j]
        if (a.contains(b) || b.contains(a) || clipped(a, "y") || clipped(b, "y")) continue
        const ra = a.getBoundingClientRect()
        const rb = b.getBoundingClientRect()
        const x = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left)
        const y = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top)
        if (x > 4 && y > 4) monta.push(`${label(a)} ⟂ ${label(b)}`)
      }
    }
    return { error: null, sale: [...new Set(sale)].slice(0, 6), corta: [...new Set(corta)].slice(0, 6), monta: [...new Set(monta)].slice(0, 6) }
  }, scope ?? null)
  expect(report.error, report.error ?? "").toBeNull()
  expect(report.sale, "se sale del ancho").toEqual([])
  expect(report.corta, "texto cortado").toEqual([])
  expect(report.monta, "controles montados uno sobre otro").toEqual([])
}

/**
 * Llaves de relleno para probar el sitio público sin backend (la revisión automática las
 * usa cuando no hay secretos): la app arranca, pero no hay ningún Supabase detrás.
 */
export const PLACEHOLDER_SUPABASE_URL = "http://127.0.0.1:54321"

/** Hay un Supabase real detrás (sin él, lo que necesita sesión no aplica). */
export const hasBackend = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
    process.env.NEXT_PUBLIC_SUPABASE_URL !== PLACEHOLDER_SUPABASE_URL,
)

/**
 * Filas llenas (docs/425): en las cuadrículas marcadas con `data-filled-rows` (franja de cifras,
 * «Qué hacer hoy», Mis negocios, tarjetas de /admin) cada fila llega hasta el borde derecho:
 * nunca un hueco gris o vacío al final.
 */
export async function expectFilledRows(page: Page) {
  const gaps = await page.evaluate(() => {
    const out: string[] = []
    for (const grid of Array.from(document.querySelectorAll<HTMLElement>("[data-filled-rows]"))) {
      const box = grid.getBoundingClientRect()
      if (box.width === 0) continue
      const style = getComputedStyle(grid)
      const right = box.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight)
      const rows = new Map<number, number>()
      for (const child of Array.from(grid.children) as HTMLElement[]) {
        const r = child.getBoundingClientRect()
        if (r.width === 0 || r.height === 0) continue
        const top = Math.round(r.top)
        rows.set(top, Math.max(rows.get(top) ?? 0, r.right))
      }
      for (const [top, rowRight] of rows) {
        if (rowRight < right - 2) out.push(`${grid.getAttribute("data-testid") ?? grid.className.slice(0, 60)} fila y=${top}: termina en ${Math.round(rowRight)}, el borde en ${Math.round(right)}`)
      }
    }
    return out
  })
  expect(gaps, "filas con hueco al final").toEqual([])
}
