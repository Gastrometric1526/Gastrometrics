/** Browser checks against the actual public pages, no account or private reads. */
import { test, expect } from "@playwright/test"
import { expectNoHorizontalOverflow, collectPageErrors } from "./helpers"
import { publicCaptureCopy } from "../lib/i18n/public-capture-copy"
const ready = process.env.NEXT_PUBLIC_SCANNER_RELEASE_READY === "true"
for (const locale of ["es", "en", "da", "fr", "pt", "zh"] as const) {
  test(`reviewed real public examples fit in ${locale}`, async ({ page, context }) => {
    const errors = collectPageErrors(page)
    await context.addInitScript(lang => localStorage.setItem("app_language", lang), locale)
    const copy = publicCaptureCopy(locale)
    const cases = [
      { route: "/", kind: "catalog" },
      { route: "/caracteristicas/ingredientes-inventario", kind: "inventory" },
      { route: "/caracteristicas/ingredientes-inventario", kind: "guide" },
      { route: "/caracteristicas/ordenes-compra", kind: "receiving" },
      { route: "/caracteristicas/ventas-pos", kind: "pos" },
    ] as const
    for (const { route, kind } of cases) {
      await page.goto(route, { waitUntil: "domcontentloaded" })
      await expect(page.locator("html")).toHaveAttribute("lang", locale)
      const figure = page.getByTestId("public-capture-" + kind)
      if (!ready && kind !== "guide") { await expect(figure).toHaveCount(0); continue }
      await figure.scrollIntoViewIfNeeded()
      const image = figure.locator("img")
      await expect(image).toBeVisible()
      await expect(image).toHaveAttribute("alt", copy.alt[kind])
      await expect(figure.locator("figcaption")).toHaveText(copy.example)
      await expect.poll(() => image.evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
      const viewport = page.viewportSize()!
      const pictureSrc = await image.evaluate(node => (node as HTMLImageElement).currentSrc)
      expect(pictureSrc).toContain(`/landing/${locale}/`)
      expect(pictureSrc).toContain(kind === "guide" && viewport.width < 640 ? "phone-guide-waste" : "desk-")
      await expectNoHorizontalOverflow(page)
      const { x, width } = (await image.boundingBox())!
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x + width).toBeLessThanOrEqual(viewport.width + 1)
    }
    expect(errors).toEqual([])
  })
}
