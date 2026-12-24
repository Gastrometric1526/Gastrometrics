import { test, expect } from "./fixtures"
import { expectNoHorizontalOverflow } from "../helpers"

for (const viewport of [{ width: 360, height: 780 }, { width: 1280, height: 900 }]) {
  test(`ventas y reportes: una navegación clara (${viewport.width}px)`, async ({ page, errors }) => {
    await page.setViewportSize(viewport)
    await page.goto("/ventas?business=main&tab=facturas", { waitUntil: "networkidle" })
    const nav = page.getByTestId("sales-reports-nav")
    const sidebar = page.locator('[data-tour="sidebar"]')
    await expect(sidebar.locator('[data-tour="nav-/ventas"]')).toHaveCount(1)
    await expect(sidebar.locator('[data-tour="nav-/estadisticas"]')).toHaveCount(0)
    await expect(nav.getByRole("link", { name: "Ventas" })).toHaveAttribute("aria-current", "page")
    await expect(nav.getByRole("link", { name: "Reportes" })).toHaveAttribute("href", "/estadisticas")
    await expect(page.getByRole("heading", { name: "Ventas", exact: true })).toBeVisible()
    await expect(page.locator("#ventas-tab-facturas")).toHaveAttribute("aria-selected", "true")
    await expectNoHorizontalOverflow(page)
    await nav.getByRole("link", { name: "Reportes" }).click()
    await expect(page).toHaveURL(/\/estadisticas$/)
    await expect(nav.getByRole("link", { name: "Reportes" })).toHaveAttribute("aria-current", "page")
    await expect(page.getByRole("heading", { name: "Reportes", exact: true })).toBeVisible()
    await expect(sidebar.locator('[data-tour="nav-/ventas"]')).toHaveCount(1)
    await expect(sidebar.locator('[data-tour="nav-/estadisticas"]')).toHaveCount(0)
    if (viewport.width < 768) {
      await expect(page.locator('[data-journey-nav="/ventas"]')).toHaveAttribute("aria-current", "page")
    }
    await expect(page.locator("#stats-tab-panorama")).toBeVisible()
    await expectNoHorizontalOverflow(page)
    await nav.getByRole("link", { name: "Ventas" }).click()
    await expect(page).toHaveURL(/\/ventas$/)
    await expect(nav.getByRole("link", { name: "Ventas" })).toHaveAttribute("aria-current", "page")
    expect(errors).toEqual([])
  })
}
