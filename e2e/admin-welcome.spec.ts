import { test, expect } from "@playwright/test"

// Integración sintética del destino real del panel, sin backend ni usuarios de producción.
// La autorización real se comprueba por separado en app/api/admin/welcome/route.test.ts.
test("Bienvenida permite encontrar cuentas con estado terminal, pendiente o desconocido", async ({ page, baseURL }) => {
  const host = new URL(baseURL || "http://localhost:3100").hostname
  test.skip(!["localhost", "127.0.0.1"].includes(host), "Solo en app local con API interceptada")
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await page.route("**/api/admin/**", async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === "/api/admin/verify") {
      await route.fulfill({ json: { unlocked: true, identity: { kind: "code" }, account: null, accountAllowed: false, canManage: true, membersReady: true, needsOwner: false } })
    } else if (path === "/api/admin/welcome") {
      await route.fulfill({ json: {
        summary: { shown: 3, done: 1, skipped: 1, pending: 1, skippedAt: {hello: 1, "1": 0, "2": 0}, import1: 1, manual1: 0, import2: 0, manual2: 0, withData: 0, donePercent: 33, skippedPercent: 33, withDataPercent: 0 },
        accounts: [
          { userId: "test-a", email: "done@example.invalid", confirmed: true, status: "done" },
          { userId: "test-b", email: "skip@example.invalid", confirmed: true, status: "skipped" },
          { userId: "test-c", email: "pending@example.invalid", confirmed: true, status: "pending" },
          { userId: "test-d", email: "unknown@example.invalid", confirmed: false, status: "unrecorded" },
        ],
      } })
    } else if (path === "/api/admin/presence") {
      await route.fulfill({ json: { count: 0, people: [] } })
    } else await route.fulfill({ status: 503, json: { error: "Not part of this synthetic scenario" } })
  })
  await page.goto("/admin?tab=crecimiento&sub=bienvenida")
  const list = page.locator("[data-welcome-accounts]")
  await expect(list.locator("li")).toHaveCount(4)
  await expect(list.getByText("Completada", { exact: true })).toBeVisible()
  await expect(list.getByText("Saltada", { exact: true })).toBeVisible()
  await expect(list.getByText("Pendiente", { exact: true })).toBeVisible()
  await expect(list.getByText("Sin registro", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Sin registro", exact: true }).click()
  await expect(list.locator("li")).toHaveCount(1)
  await expect(list.getByText("unknown@example.invalid", { exact: true })).toBeVisible()
  await expect(list.getByText("correo sin confirmar", { exact: true })).toBeVisible()
  expect(errors).toEqual([])
})
