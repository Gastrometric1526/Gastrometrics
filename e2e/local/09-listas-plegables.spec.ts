/**
 * Listas desplegables y secciones plegables abiertas (pedido del dueño, docs/407): en cada
 * módulo, a 1280 px y a 360 px, se abre cada lista (selectores de Radix y menús) y cada
 * sección plegable, y se mide que nada quede fuera de la pantalla, pegado al borde ni con
 * el texto de una opción cortado. 02 mide los módulos con todo cerrado; esta, abiertos.
 */

import type { Page } from "@playwright/test"
import { test, expect, closeOpenSelects } from "./fixtures"
import { expectCleanLayout, expectNoHorizontalOverflow } from "../helpers"
import { MODULES } from "./modules"

/** Lo mínimo que una lista abierta guarda del borde (las piezas compartidas piden 12 px). */
const MIN_EDGE = 8
const MAX_LISTS = 8
const MAX_SECTIONS = 10

async function measureOpenList(page: Page) {
  return page.evaluate((minEdge) => {
    const W = document.documentElement.clientWidth
    const H = document.documentElement.clientHeight
    const lists = [...document.querySelectorAll<HTMLElement>('[role="listbox"],[role="menu"]')].filter((e) => {
      const r = e.getBoundingClientRect()
      return r.width > 0 && r.height > 0
    })
    const problems: string[] = []
    for (const list of lists) {
      const r = list.getBoundingClientRect()
      const name = (list.getAttribute("aria-label") || list.textContent || "").trim().replace(/\s+/g, " ").slice(0, 40)
      if (r.left < minEdge - 0.5 || r.right > W - minEdge + 0.5) problems.push(`«${name}» pegada o fuera por los lados (${Math.round(r.left)}–${Math.round(r.right)} de ${W})`)
      if (r.top < -0.5 || r.bottom > H + 0.5) problems.push(`«${name}» fuera por arriba o abajo (${Math.round(r.top)}–${Math.round(r.bottom)} de ${H})`)
      for (const opt of list.querySelectorAll<HTMLElement>('[role="option"],[role="menuitem"]')) {
        if (opt.scrollWidth > opt.clientWidth + 2) problems.push(`opción «${(opt.textContent || "").trim().slice(0, 40)}» cortada (${opt.scrollWidth}/${opt.clientWidth})`)
      }
    }
    return { count: lists.length, problems }
  }, MIN_EDGE)
}

async function openEveryList(page: Page, path: string) {
  const triggers = page.locator('main [role="combobox"]:visible:not([disabled]), main button[aria-haspopup="menu"]:visible:not([disabled])')
  const total = Math.min(await triggers.count(), MAX_LISTS)
  for (let i = 0; i < total; i++) {
    const trigger = triggers.nth(i)
    if (!(await trigger.isVisible())) continue
    await trigger.scrollIntoViewIfNeeded()
    await trigger.click()
    await page.waitForTimeout(250)
    const { count, problems } = await measureOpenList(page)
    expect(problems, `${path}: lista ${i + 1}`).toEqual([])
    if (count > 0) await page.keyboard.press("Escape")
    await closeOpenSelects(page)
  }
}

async function openEverySection(page: Page) {
  const toggles = page.locator('main button[aria-expanded="false"]:visible:not([aria-haspopup]):not([role="combobox"])')
  const total = Math.min(await toggles.count(), MAX_SECTIONS)
  for (let i = 0; i < total; i++) {
    // Al abrir una, las de abajo cambian de lugar: siempre la primera que sigue cerrada.
    const toggle = toggles.first()
    if (!(await toggle.isVisible())) break
    await toggle.scrollIntoViewIfNeeded()
    await toggle.click()
    await page.waitForTimeout(200)
  }
}

for (const size of [
  { name: "computadora", width: 1280, height: 900 },
  { name: "celular", width: 360, height: 780 },
]) {
  test.describe(size.name, () => {
    test.use({ viewport: { width: size.width, height: size.height } })
    for (const m of MODULES) {
      test(`${m.path}: listas y secciones plegables abiertas, dentro de la pantalla`, async ({ page, errors }) => {
        await page.goto(m.path, { waitUntil: "networkidle" })
        await expect(page.locator("main").first()).toContainText(m.text)
        await openEverySection(page)
        await expectNoHorizontalOverflow(page)
        await expectCleanLayout(page)
        await openEveryList(page, m.path)
        expect(errors, `errores en ${m.path}`).toEqual([])
      })
    }
  })
}
