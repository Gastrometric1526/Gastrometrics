/** La receta Pizza de 01 es el fixture base, sin mutarlo. Este archivo separado impide
 * que reintentar el escalado vuelva a crear los ingredientes del recorrido serial 01. */
import { createClient } from "@supabase/supabase-js"
import { test, expect, isLocal, localEnv } from "./fixtures"

test.skip(!isLocal(), "Solo contra el Supabase local de Docker.")

test("Ficha: cantidad objetivo, vista previa, restablecer, guardar copia y conservar original", async ({ page, errors }) => {
  const env = localEnv()
  const owner = env.E2E_OWNER_ID
  if (!owner || !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(env.NEXT_PUBLIC_SUPABASE_URL)) throw new Error("Entorno E2E no local")
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  const copyName = "Pizza de prueba ×3"
  const baseQuery = () => db.from("recipes").select("id,name,data").eq("owner_id", owner).is("business_id", null)
  const { data: original, error: originalError } = await baseQuery().eq("name", "Pizza de prueba").single()
  expect(originalError).toBeNull()
  expect(original).toBeTruthy()
  const originalId = original!.id
  expect(original!.data.yieldAmount).toBe(1)
  expect(original!.data.ingredients[0].quantity).toBe(200)
  const originalURL = `/ficha-tecnica/${encodeURIComponent(originalId)}?business=main&mode=edit`
  const rows = page.locator('[data-tour="ficha-ingredients-table"] tbody tr')
  const qty = rows.nth(0).locator("td").nth(3).locator("input").first()
  const target = page.locator("#paxModifier")
  try {
    await page.goto(`/ficha-tecnica/${encodeURIComponent(originalId)}?business=main&mode=view`)
    await page.getByRole("button", { name: "Editar", exact: true }).click()
    await expect(target).toBeEditable()
    const pack = page.locator('[data-tour="ficha-pax"]')
    const margin = page.locator("#contributionMargin")
    await expect(page.getByLabel("Multiplicador por pax", { exact: true })).toBeVisible()
    await expect(pack.locator("[data-info-hint]")).toBeVisible()
    const marginRect = await margin.boundingBox()
    const packRect = await target.boundingBox()
    expect(marginRect).not.toBeNull()
    expect(packRect).not.toBeNull()
    expect(Math.abs(marginRect!.y - packRect!.y)).toBeLessThan(4)
    expect(packRect!.x).toBeGreaterThan(marginRect!.x)
    await pack.locator("[data-info-hint]").click()
    await expect(page.getByText("si rinde 10 y necesitas 12", {exact:false})).toBeVisible()
    await page.keyboard.press("Escape")
    await target.fill("2")
    await expect(qty).toHaveValue("400")
    await expect(pack).toContainText("×2")
    await page.getByRole("button", { name: /Exportar PDF/ }).click()
    await expect(page.getByRole("dialog").getByText("Multiplicador por pax (×2)",{exact:false})).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(qty).toHaveAttribute("readonly", "")
    await expect(rows.nth(0).locator("td").nth(3)).toContainText("↑")
    await page.getByRole("button", { name: "Restablecer cantidades" }).click()
    await expect(qty).toHaveValue("200")
    await page.setViewportSize({ width: 360, height: 780 })
    await expect(pack).toBeVisible()
    const mobileMargin = await margin.boundingBox()
    const mobilePack = await target.boundingBox()
    expect(mobileMargin).not.toBeNull()
    expect(mobilePack).not.toBeNull()
    expect(mobilePack!.y).toBeGreaterThan(mobileMargin!.y)
    expect(mobilePack!.x + mobilePack!.width).toBeLessThanOrEqual(360)
    await pack.locator("[data-info-hint]").click()
    await expect(page.getByText("si rinde 10 y necesitas 12", {exact:false})).toBeVisible()
    await page.keyboard.press("Escape")
    await target.fill("3")
    await expect(qty).toHaveValue("600")
    await page.locator('[data-journey="ficha-save-btn"]').click()
    const confirm = page.getByRole("alertdialog", { name: "¿Guardar una copia escalada?" })
    await expect(confirm.locator("#scaledCopyName")).toHaveValue(copyName)
    await confirm.getByRole("button", { name: "Guardar copia", exact: true }).click()
    await expect(page.getByText(`«${copyName}» se guardó en Mis Recetas`).first()).toBeVisible({ timeout: 20_000 })
    // Mis Recetas consume «saved» y retira ese parámetro con router.replace; la
    // persistencia se verifica directamente, no leyendo una URL transitoria.
    await expect(page).toHaveURL(/\/mis-recetas(?:\?|$)/)
    const { data: copy, error } = await baseQuery().eq("name", copyName).single()
    expect(error).toBeNull()
    expect(copy).toBeTruthy()
    expect(copy!.id).not.toBe(originalId)
    expect(copy!.data.yieldAmount).toBe(3)
    expect(copy!.data.ingredients[0].quantity).toBe(600)
    const { data: source, error: sourceError } = await baseQuery().eq("id", originalId).single()
    expect(sourceError).toBeNull()
    expect(source!.data.yieldAmount).toBe(1)
    expect(source!.data.ingredients[0].quantity).toBe(200)
    await page.goto(originalURL)
    await expect(page.locator("#yieldAmount")).toHaveValue("1")
    await expect(qty).toHaveValue("200")
    expect(errors).toEqual([])
  } finally {
    // Solo la propia receta ficticia, no el original ni datos de otros tests.
    const { error } = await db.from("recipes").delete().eq("owner_id", owner).is("business_id", null).eq("name", copyName).neq("id", originalId)
    if (error) throw error
  }
})
