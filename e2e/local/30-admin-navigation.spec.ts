/** Actual UI navigation of each preserved Admin section, twice on desktop and phone.
 * Only against disposable local fixtures. Never invoke writes, payments or recovery. */
import { test, expect, isLocal, localEnv } from "./fixtures"
import { ADMIN_SPACES, spaceParts } from "../../lib/admin/nav"
import { expectNoHorizontalOverflow } from "../helpers"

for (const viewport of [{ width: 1280, height: 900 }, { width: 360, height: 780 }]) {
  test(`administration navigation and guide ${viewport.width}px`, async ({ page, context, errors }) => {
    test.setTimeout(300_000)
    if (!isLocal() || process.env.E2E_BASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL !== localEnv().NEXT_PUBLIC_SUPABASE_URL) throw Error("Requires disposable local application")
    const backend = new URL(localEnv().NEXT_PUBLIC_SUPABASE_URL)
    if (!["127.0.0.1", "localhost"].includes(backend.hostname)) throw Error("Only local backend")
    const origins = new Set(["http://localhost:3100", "http://127.0.0.1:3100", backend.origin])
    await context.route("**/*", route => origins.has(new URL(route.request().url()).origin) ? route.continue() : route.abort("blockedbyclient"))
    await page.setViewportSize(viewport)
    await context.addInitScript(() => localStorage.setItem("tour_completed_admin-panel", "true"))
    await page.goto("/admin")
    expect(process.env.ADMIN_PASSCODE).toBeTruthy()
    expect((await page.request.post("/api/admin/verify", { data: { passcode: process.env.ADMIN_PASSCODE } })).status()).toBe(200)
    await page.reload()
    await expect(page.locator("[data-admin-today]")).toBeVisible()
    for (const selector of ['header h1', '[data-tour="admin-bell"] button', '[data-tour="admin-logout"]']) {
      const box = await page.locator(selector).boundingBox()
      expect(box, selector).toBeTruthy()
      expect(box!.x, selector).toBeGreaterThanOrEqual(0)
      expect(box!.x + box!.width, selector).toBeLessThanOrEqual(viewport.width + 1)
    }
    const mobile = viewport.width < 1024
    const spaceSelector = mobile ? "data-admin-space-mobile" : "data-admin-space"
    for (let repeat = 0; repeat < 2; repeat++) {
      for (const sp of ADMIN_SPACES) {
        const tab = page.locator(`[${spaceSelector}="${sp.id}"]`)
        await tab.click()
        await expect(tab).toHaveAttribute("aria-current", "page")
        if (sp.id === "hoy") {
          const map = page.locator("[data-admin-map]")
          await map.locator("summary").click()
          await expect(map).toHaveAttribute("open", "")
          await map.locator("summary").click()
          await expect(map).not.toHaveAttribute("open", "")
          continue
        }
        const view = page.locator(`[data-admin-space-view="${sp.id}"]`)
        const all = spaceParts(sp)
        await expect(view.locator("[data-admin-part]")).toHaveCount(all.length)
        for (const [gi, group] of sp.groups.entries()) {
          if (mobile && group.label) {
            const disclosure = view.locator(`[data-admin-group="${gi}"]`)
            if (await disclosure.getAttribute("aria-expanded") !== "true") await disclosure.click()
            await expect(disclosure).toHaveAttribute("aria-expanded", "true")
          }
          for (const part of group.parts) {
            const control = view.locator(`[data-admin-part="${part.sub}"][data-admin-part-tab="${part.tab}"]`)
            await control.click()
            await expect(control).toHaveAttribute("aria-current", "page")
            await expect(view.locator(`[data-admin-block="${part.sub}"]`)).toBeVisible()
            expect(new URL(page.url()).searchParams.get("sub")).toBe(part.sub)
            await expectNoHorizontalOverflow(page)
            if (part.tab === "crecimiento" && part.sub === "numeros") {
              await page.locator('[data-admin-period="30"]').click()
              await expect(page.locator('[data-admin-period="30"]')).toHaveAttribute("aria-pressed", "true")
              await page.locator('[data-admin-period="7"]').click()
              await expect(page.locator('[data-admin-period="7"]')).toHaveAttribute("aria-pressed", "true")
            }
          }
        }
        const how = view.getByRole("button", { name: /cómo se usa/i }).first()
        if (await how.count()) {
          if (await how.getAttribute("aria-expanded") !== "true") await how.click()
          await expect(how).toHaveAttribute("aria-expanded", "true")
          await how.click()
          await expect(how).toHaveAttribute("aria-expanded", "false")
        }
      }
      // Full guide remains independently accessible and contains all tasks.
      await page.locator(`[${spaceSelector}="sistema"]`).click()
      await page.locator('[data-admin-part="guia"]').click()
      await expect(page.locator("#admin-task-restore")).toBeVisible()
      await expect(page.locator("#admin-task-plan")).toBeVisible()
      await page.locator(`[${spaceSelector}="hoy"]`).click()
      await expect(page.locator("[data-tour=admin-quick]")).toBeVisible()
    }
    expect(errors).toEqual([])
  })
}
