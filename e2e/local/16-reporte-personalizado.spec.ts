import { test, expect, isLocal } from "./fixtures"

test.skip(!isLocal(), "Solo contra la base local de pruebas")
test("el diálogo de Reportes permite elegir secciones y cabe en un celular de 360 px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 })
  await page.goto("/estadisticas")
  const button = page.getByTestId("report-export-button")
  await expect(button).toBeVisible()
  await button.click()
  const dialog = page.getByTestId("report-export-dialog")
  await expect(dialog).toBeVisible()
  const bounds = await dialog.boundingBox()
  expect(bounds!.x).toBeGreaterThanOrEqual(0)
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(360)
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  await dialog.getByRole("button", { name: /Seleccionar todo/i }).click()
  expect(await dialog.locator('[aria-checked="true"]').count()).toBeGreaterThan(1)
  await dialog.getByRole("button", { name: /Limpiar selección/i }).click()
  await expect(dialog.getByRole("button", { name: "Exportar PDF" })).toBeDisabled()
})

test("Tiempos de servicio es una pestaña de Reportes y se adapta a móvil y escritorio",async({page})=>{
  for(const width of [360,1280]){
    await page.setViewportSize({width,height:800})
    await page.goto("/estadisticas?tab=service-times")
    const report=page.getByTestId("service-timing-report")
    await expect(report).toBeVisible()
    await expect(page.getByRole("tab",{name:"Tiempos de servicio",exact:true})).toHaveAttribute("aria-selected","true")
    await expect(report.getByRole("status")).toHaveCount(0,{timeout:20000})
    await expect(report.getByRole("alert")).toHaveCount(0)
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true)
  }
})
