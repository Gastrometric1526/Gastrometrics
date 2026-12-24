import { expect, test } from "@playwright/test"

// docs/464: el modo elegido y el resuelto por el sistema son cosas distintas.
// Se usa la pantalla real de entrada, sin sesión ni datos escritos fuera de localStorage.
test("Claro blanco, Sistema clásico/oscuro y acento de negocio sobreviven la recarga", async ({ page }) => {
  const root = page.locator("html")
  const token = (name: string) => root.evaluate((el, key) => getComputedStyle(el).getPropertyValue(key).trim(), name)

  await page.emulateMedia({ colorScheme: "light" })
  await page.goto("/login")
  await page.evaluate(() => {
    localStorage.setItem("theme", "light")
    localStorage.setItem("main_color_theme", "morado")
    localStorage.setItem("business_demo-theme_color_theme", "oliva")
  })
  await page.reload()
  await expect(root).toHaveAttribute("data-display-mode", "light")
  await expect(root).toHaveAttribute("data-theme", "morado")
  await expect.poll(() => token("--background")).toBe("0 0% 100%")
  await expect.poll(() => token("--card")).toBe("0 0% 100%")
  await expect.poll(() => token("--primary")).toBe("271 65% 48%")

  await page.goto("/login?business=demo-theme")
  await expect(root).toHaveAttribute("data-theme", "oliva")
  await expect.poll(() => token("--background")).toBe("0 0% 100%")
  await expect.poll(() => token("--primary")).toBe("78 42% 32%")

  await page.evaluate(() => localStorage.setItem("theme", "system"))
  await page.reload()
  await expect(root).toHaveAttribute("data-display-mode", "system")
  await expect(root).not.toHaveClass(/\bdark\b/)
  await expect.poll(() => token("--background")).toBe("36 60% 96.5%")
  await expect.poll(() => token("--primary")).toBe("78 42% 32%")

  // Cambiar el modo del sistema operativo no cambia la preferencia ni el color.
  await page.emulateMedia({ colorScheme: "dark" })
  await expect(root).toHaveClass(/\bdark\b/)
  await expect(root).toHaveAttribute("data-display-mode", "system")
  await expect.poll(() => token("--background")).not.toBe("36 60% 96.5%")
  const darkCanvas = await token("--background")
  await expect.poll(() => token("--primary")).toBe("78 42% 32%")

  await page.evaluate(() => localStorage.setItem("theme", "dark"))
  await page.reload()
  await expect(root).toHaveAttribute("data-display-mode", "dark")
  await expect.poll(() => token("--background")).toBe(darkCanvas)
  await page.emulateMedia({ colorScheme: "light" })
  await expect(root).toHaveClass(/\bdark\b/)

  // Sitio público: no hereda ni el modo explícito ni el color del negocio.
  await page.goto("/")
  await expect(root).toHaveAttribute("data-display-mode", "marketing")
  await expect(root).toHaveAttribute("data-theme", "naranja-brasa")
  await expect(root).not.toHaveClass(/\bdark\b/)
  await expect.poll(() => token("--background")).toBe("36 60% 96.5%")
  expect(await page.evaluate(() => localStorage.getItem("theme"))).toBe("dark")
})
