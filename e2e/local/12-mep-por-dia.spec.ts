/**
 * MEP por día y por estación (docs/431): se elige qué se prepara un día y cuánto, se pasa una
 * preparación a otra estación y se agrega una que no está en el menú; todo queda guardado en la
 * cuenta. Crea su propio menú y sus recetas.
 */

import { createClient } from "@supabase/supabase-js"
import { test, expect, localEnv } from "./fixtures"

const env = localEnv()

test("MEP: elegir el día y la cantidad, cambiar de estación y agregar una preparación (docs/431)", async ({ page, errors }) => {
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  const owner = env.E2E_OWNER_ID
  const now = new Date().toISOString()
  const recipe = (id: string, name: string, classification: string, yieldAmount: number, yieldUnit: string) => ({
    id, owner_id: owner, business_id: null, name, classification, is_sub_recipe: false,
    data: { plate: "", servings: yieldAmount, yieldAmount, yieldUnit, ingredients: [], procedure: ["Preparar"], totalCost: 0, costPerServing: 0, metadata: { createdAt: now, updatedAt: now, version: 1 } },
  })
  const saved = await db.from("recipes").upsert([
    recipe("e2e-mep-plato", "Plato de la MEP", "Línea caliente (Cuisine chaude)", 10, "porciones"),
    recipe("e2e-mep-extra", "Aderezo fuera del menú", "Línea fría (Garde-manger / Cuisine froide)", 500, "ml"),
  ])
  expect(saved.error).toBeNull()
  const menu = await db.from("menus").upsert({
    id: "e2e-mep-menu", business_id: null, owner_id: owner, name: "Menú de la MEP",
    data: { plannedServings: 40, steps: [{ id: "s1", name: "Plato Fuerte", order: 1 }], items: [{ id: "i1", recipeId: "e2e-mep-plato", stepId: "s1", section: "fuerte", enabled: true }], createdAt: now, updatedAt: now },
  })
  expect(menu.error).toBeNull()

  await page.goto("/mep?menu=e2e-mep-menu", { waitUntil: "networkidle" })

  // Hoy: el plato, pero solo 15 de las 40 porciones
  await page.locator("[data-mep-day]").nth(1).click()
  await expect(page.getByText("Todavía no hay nada para este día")).toBeVisible()
  await page.getByTestId("mep-day-choose").click()
  const row = page.locator('[data-mep-day-row="dish:e2e-mep-plato"]')
  await row.getByRole("checkbox").click()
  await expect(row.getByRole("textbox")).toHaveValue("40")
  await row.getByRole("textbox").fill("15")
  await page.getByTestId("mep-day-save").click()
  await expect(page.locator('[data-mep-toggle="dish:e2e-mep-plato"]')).toBeVisible()
  await expect(page.getByText("15 porciones")).toBeVisible()

  // Cambiar de estación
  await page.locator('[data-mep-toggle="dish:e2e-mep-plato"]').click()
  await page.locator('[data-mep-move="dish:e2e-mep-plato"]').click()
  await page.getByTestId("mep-move-list").getByRole("button", { name: "Pastelería" }).click()
  await expect(page.getByRole("heading", { name: /Pastelería/ })).toBeVisible()

  // Agregar una que no está en el menú: entra también al día elegido
  await page.getByTestId("mep-add").click()
  await page.getByTestId("mep-add-list").getByRole("button", { name: /Aderezo fuera del menú/ }).click()
  await page.getByTestId("mep-add-confirm").click()
  await expect(page.locator('[data-mep-toggle="extra:e2e-mep-extra"]')).toBeVisible()

  // Queda en la cuenta
  await expect
    .poll(async () => (await db.from("pos_data").select("data").eq("id", `main:${owner}::mep`).maybeSingle()).data?.data?.menus?.["e2e-mep-menu"]?.extras?.length)
    .toBe(1)
  await page.reload({ waitUntil: "networkidle" })
  await page.locator("[data-mep-day]").nth(1).click()
  await expect(page.getByText("15 porciones")).toBeVisible()
  await expect(page.getByRole("heading", { name: /Pastelería/ })).toBeVisible()
  await expect(page.locator('[data-mep-toggle="extra:e2e-mep-extra"]')).toBeVisible()

  // El día de preparación no cambia silenciosamente la cantidad de compras.
  await expect(page.getByTestId("mep-purchase-scope")).toContainText("todo el menú")
  await expect(page.getByRole("link", { name: "Comprar para todo el menú" })).toHaveAttribute("href", "/business/main/ordenes-compra?fromMenu=e2e-mep-menu")

  // Volver desde MEP abre precisamente el menú seleccionado, no la lista general ni otro menú.
  await page.getByRole("link", { name: "Editar menú" }).click()
  await expect(page.locator('[role="dialog"]:visible').last().locator("#menuName")).toHaveValue("Menú de la MEP")
  await expect.poll(() => new URL(page.url()).searchParams.get("edit")).toBeNull()

  // Deja la cuenta como estaba para las demás pruebas
  await db.from("pos_data").delete().eq("id", `main:${owner}::mep`)
  await db.from("menus").delete().eq("id", "e2e-mep-menu")
  await db.from("recipes").delete().in("id", ["e2e-mep-plato", "e2e-mep-extra"])
  expect(errors).toEqual([])
})
