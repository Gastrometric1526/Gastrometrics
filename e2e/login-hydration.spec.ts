import { test, expect } from "@playwright/test"

// Real public form with its initial JS delivery deliberately held. Never
// submit credentials or call an authentication endpoint in this test.
test("login fields wait for hydration before accepting input", async ({ page }) => {
  let release!: () => void
  const blocked = new Promise<void>(resolve => { release = resolve })
  let held = 0
  await page.route("**/_next/static/**/*.js", async route => {
    held++
    await blocked
    await route.continue()
  })
  try {
    await page.goto("/login", { waitUntil: "commit" })
    const email = page.locator("#email"), password = page.locator("#password")
    const submit = page.locator('button[type="submit"]')
    await expect(email).toBeVisible()
    await expect(email).toBeDisabled()
    await expect(password).toBeDisabled()
    await expect(submit).toBeDisabled()
    expect(held).toBeGreaterThan(0)
    release()
    await expect(email).toBeEnabled()
    await expect(password).toBeEnabled()
    await expect(submit).toBeEnabled()
    for (let i=0;i<2;i++) {
      await email.fill(`synthetic-${i}@example.test`)
      await password.fill(`synthetic-${i}-not-a-password`)
      await expect(email).toHaveValue(`synthetic-${i}@example.test`)
      await expect(password).toHaveValue(`synthetic-${i}-not-a-password`)
      await email.clear(); await password.clear()
      await expect(email).toHaveValue(""); await expect(password).toHaveValue("")
    }
  } finally { release() }
})
