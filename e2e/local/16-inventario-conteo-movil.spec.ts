/** Real 360 px count regression; isolated local Supabase account/business only. */
import { createClient } from "@supabase/supabase-js"
import { test, expect, isLocal, localEnv } from "./fixtures"

test("counting on a phone preserves presentations, blank/zero, draft and OCR review", async ({ page, errors }) => {
  test.skip(!isLocal(), "Local Supabase only")
  const env = localEnv()
  const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  const business = "test-mobile-inventory-count"
  const bottle = business + "-bottle"
  const onion = business + "-onion"
  const salt = business + "-salt"
  const must = (r: {error: unknown}) => { if (r.error) throw r.error }
  try {
    must(await db.from("businesses").upsert({id:business,owner_id:env.E2E_OWNER_ID,name:"Prueba conteo móvil",data:{}}))
    must(await db.from("ingredients").upsert([
      {id:bottle,business_id:business,owner_id:env.E2E_OWNER_ID,name:"Vino de prueba",category:"VINOS",data:{unit:"mililitros",presentation:"Botella",originalNetContent:500,pricing:{netContent:450,purchasePrice:100,pricePerUnit:100/450}}},
      {id:onion,business_id:business,owner_id:env.E2E_OWNER_ID,name:"Cebolla prueba",category:"VEGETAL",data:{unit:"kilogramos",presentation:"Bolsa",pricing:{netContent:1,purchasePrice:20,pricePerUnit:20}}},
      {id:salt,business_id:business,owner_id:env.E2E_OWNER_ID,name:"Sal prueba",category:"SAL",data:{unit:"gramos",presentation:"Bolsa",pricing:{netContent:100,purchasePrice:10,pricePerUnit:0.1}}},
    ]))
    must(await db.from("inventory_items").upsert([
      {id:bottle,business_id:business,owner_id:env.E2E_OWNER_ID,data:{name:"Vino de prueba",unit:"mililitros",currentStock:500,minStock:0,price:100}},
      {id:onion,business_id:business,owner_id:env.E2E_OWNER_ID,data:{name:"Cebolla prueba",unit:"kilogramos",currentStock:4,minStock:0,price:20}},
      {id:salt,business_id:business,owner_id:env.E2E_OWNER_ID,data:{name:"Sal prueba",unit:"gramos",currentStock:50,minStock:0,price:10}},
    ]))
    await page.setViewportSize({width:360,height:780})
    await page.goto(`/inventario?business=${business}`,{waitUntil:"networkidle"})
    await page.getByRole("button",{name:"Contar existencias",exact:true}).filter({visible:true}).first().click()
    let dialog = page.getByRole("dialog")
    await dialog.getByRole("button",{name:/Siguiente/}).click()
    const list = page.getByTestId("inventory-count-mobile-list")
    await expect(list).toBeVisible()
    const b=list.locator(`[data-count-mobile-row="${bottle}"]`)
    const o=list.locator(`[data-count-mobile-row="${onion}"]`)
    const s=list.locator(`[data-count-mobile-row="${salt}"]`)
    await expect(b).toContainText("Botella")
    await expect(b.locator("input").first()).toHaveValue("")
    await b.locator("input").first().fill("2")
    await expect(b).toContainText(/1000/)
    await b.locator("input").first().fill("1.5")
    await expect(b).toContainText(/750/)
    await b.locator("input").first().fill("2")
    await o.locator("input").first().fill("0")
    await expect(s.locator("input").first()).toHaveValue("")
    await expect(page.getByTestId("inventory-count-progress")).toContainText("2 de 3 contados")
    expect(await list.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true)
    const inputBounds=await b.locator("input").first().boundingBox()
    expect(inputBounds?.height).toBeGreaterThanOrEqual(44)
    await dialog.getByRole("button",{name:"Pendientes",exact:true}).click()
    await expect(b).toHaveCount(0)
    await expect(o).toHaveCount(0)
    await expect(s).toBeVisible()
    await dialog.getByRole("button",{name:"Todos",exact:true}).click()
    // Import cannot overwrite the user's bottle or zero. The blank salt stays
    // blank until the user applies the reviewed proposal.
    await dialog.locator('input[type="file"]').first().setInputFiles({name:"count.txt",mimeType:"text/plain",buffer:Buffer.from("Vino de prueba 1 botella\nCebolla prueba 2 kg\nSal prueba 0 g")})
    await expect(dialog.getByRole("button",{name:/Aplicar cantidades revisadas/})).toBeVisible()
    await expect(s.locator("input").first()).toHaveValue("")
    await dialog.getByRole("button",{name:/Aplicar cantidades revisadas/}).click()
    await expect(s.locator("input").first()).toHaveValue("0")
    await expect(b.locator("input").first()).toHaveValue("2")
    await expect(o.locator("input").first()).toHaveValue("0")
    // Save draft locally, not stock, and resume the same browser session.
    await dialog.getByRole("button",{name:"Guardar borrador"}).click()
    await expect(dialog).toBeHidden()
    const unchanged=await db.from("inventory_items").select("id,data").eq("business_id",business)
    expect(unchanged.data?.find(i=>i.id===bottle)?.data.currentStock).toBe(500)
    await page.getByRole("button",{name:"Contar existencias",exact:true}).filter({visible:true}).first().click()
    dialog=page.getByRole("dialog")
    await expect(list).toBeVisible()
    await expect(b.locator("input").first()).toHaveValue("2")
    await expect(o.locator("input").first()).toHaveValue("0")
    await dialog.getByRole("button",{name:"Revisar conteo"}).click()
    await expect(dialog).toContainText(/1000/)
    await expect(dialog).toContainText("Cebolla prueba")
    await expect(dialog.getByRole("button",{name:"Guardar",exact:true})).toBeVisible()
    expect(errors).toEqual([])
  } finally {
    await db.from("inventory_snapshots").delete().eq("business_id",business)
    await db.from("inventory_items").delete().eq("business_id",business)
    await db.from("ingredients").delete().eq("business_id",business)
    await db.from("businesses").delete().eq("id",business)
  }
})
