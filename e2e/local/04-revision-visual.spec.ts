/**
 * Revisión visual (pedido del dueño, docs/363): «que todos los márgenes estén bien, nada se
 * salga ni nada se monte, en todo mensaje, notificación, número, casilla, panel y ventana».
 * Corre contra el Supabase local (docs/357), después de 01–03 (ya hay datos y un negocio).
 * Solo abre y cierra ventanas: no guarda nada.
 */

import { test, expect } from "./fixtures"
import { expectCleanLayout } from "../helpers"
import type { Page } from "@playwright/test"

// Menú lateral (docs/363): plegado y en una pantalla baja, Ventas, Reportes, Negocios e Invita
// quedaban cortados y sin forma de llegar a ellos. Tiene que poder desplazarse hasta el último.
for (const collapsed of [true, false]) {
  test(`menú lateral ${collapsed ? "plegado" : "abierto"} en una pantalla baja: se llega hasta el último ítem`, async ({ page, context, errors }) => {
    await context.addInitScript((c) => localStorage.setItem("sidebar-collapsed", JSON.stringify(c)), collapsed)
    await page.setViewportSize({ width: 1280, height: 600 })
    await page.goto("/dashboard", { waitUntil: "networkidle" })
    const nav = page.locator('[data-tour="sidebar"] nav')
    const last = nav.locator("a").last()
    await last.scrollIntoViewIfNeeded()
    const box = await nav.boundingBox()
    const item = await last.boundingBox()
    expect(box && item, "menú e ítem visibles").toBeTruthy()
    expect(item!.y + item!.height, "el último ítem queda dentro del menú").toBeLessThanOrEqual(box!.y + box!.height + 1)
    expect(await nav.evaluate((n) => getComputedStyle(n).overflowY), "el menú se desplaza").not.toBe("hidden")
    expect(errors).toEqual([])
  })
}

/** Abre una ventana con `open`, revisa que se vea bien y la cierra sin guardar. */
async function checkDialog(page: Page, path: string, open: (page: Page) => Promise<void>) {
  await page.goto(path, { waitUntil: "networkidle" })
  await open(page)
  const dialog = page.locator('[role="dialog"]:visible, [role="alertdialog"]:visible').last()
  await expect(dialog).toBeVisible()
  await expectCleanLayout(page, '[role="dialog"], [role="alertdialog"]')
  // La ventana cabe en la pantalla (o se desplaza por dentro).
  const fits = await dialog.evaluate((d) => {
    const r = d.getBoundingClientRect()
    const scrolls = [d, ...d.querySelectorAll("*")].some((e) => /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight)
    return r.top >= -1 && (r.bottom <= window.innerHeight + 1 || scrolls)
  })
  expect(fits, "la ventana cabe en la pantalla o se desplaza por dentro").toBe(true)
  await page.keyboard.press("Escape")
}

const DIALOGS: { name: string; path: string; open: (page: Page) => Promise<void> }[] = [
  { name: "Nuevo ingrediente", path: "/ingredientes", open: (p) => p.locator('[data-tour="ing-new"]').click() },
  { name: "Importar lista de ingredientes", path: "/ingredientes", open: (p) => p.locator('[data-tour="ing-import"]').click() },
  { name: "Gestionar mermas", path: "/ingredientes", open: async (p) => { await p.getByTestId("ingredients-more-actions").click(); await p.locator('[data-tour="ingredientes-merma-button"]').click() } },
  { name: "Crear nuevo negocio", path: "/negocios", open: (p) => p.locator('[data-tour="negocios-new"]').click() },
  // docs/392: en el celular Configuración está en el cajón del menú; antes esta prueba se
  // saltaba ahí. Ahora abre el cajón, espera a que el botón entre en pantalla y lo toca.
  {
    name: "Configuración",
    path: "/dashboard",
    open: async (p) => {
      const button = p.getByRole("button", { name: "Configuración" }).first()
      const width = p.viewportSize()?.width ?? 1280
      if (width < 768) {
        await p.locator('[data-journey="menu-button"]').click()
        await expect
          .poll(async () => {
            const box = await button.boundingBox()
            return !!box && box.x >= 0 && box.x + box.width <= width
          }, { message: "el botón Configuración entra en pantalla al abrir el cajón" })
          .toBe(true)
      }
      await button.click()
    },
  },
]

for (const size of [
  { name: "computadora", width: 1280, height: 800 },
  { name: "celular", width: 360, height: 740 },
]) {
  test.describe(`ventanas en ${size.name}`, () => {
    test.use({ viewport: { width: size.width, height: size.height } })
    for (const d of DIALOGS) {
      test(`${d.name}: nada se sale, se corta ni se monta`, async ({ page, errors }) => {
        await checkDialog(page, d.path, d.open)
        expect(errors).toEqual([])
      })
    }
  })
}
