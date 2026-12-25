/** Regression of CI130: a cold catalog must follow the actual cache snapshot
 * when auth/load completes, not a local copy taken before it did. Local DB only. */
import { randomUUID } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import { test, expect, isLocal, localEnv } from "./fixtures"

test("Ingredientes: confirmed cold rows reappear after reload; merma and different business remain accurate", async ({page})=>{
  test.skip(!isLocal(),"Local Supabase only")
  const env=localEnv()
  const db=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}})
  const businesses=["test-reload-"+randomUUID(),"test-reload-"+randomUUID()]
  const names=["Harina recarga E2E","Tomate recarga E2E","Otro negocio E2E"]
  try {
    expect((await db.from("businesses").insert(businesses.map(id=>({id,owner_id:env.E2E_OWNER_ID,name:id,data:{}})))).error).toBeNull()
    expect((await db.from("ingredients").insert(names.map((name,i)=>({id:randomUUID(),business_id:businesses[i===2?1:0],owner_id:env.E2E_OWNER_ID,name,category:"OTROS",data:{unit:"gramos",presentation:"Bolsa",pricing:{purchasePrice:100,netContent:1000,pricePerUnit:.1}}})))).error).toBeNull()
    // A cold response is deliberately slow, but still genuine DB data.
    await page.route("**/rest/v1/ingredients?**",async route=>{
      if(route.request().method()==="GET")await new Promise(r=>setTimeout(r,350))
      await route.continue()
    })
    await page.goto("/ingredientes?business="+businesses[0])
    const rows=page.locator("[data-ingredient-row]")
    await expect(rows).toHaveCount(2)
    await expect(rows.filter({hasText:names[0]})).toBeVisible()
    await expect(rows.filter({hasText:names[1]})).toBeVisible()
    await expect(rows.filter({hasText:names[2]})).toHaveCount(0)
    await page.reload()
    await expect(rows).toHaveCount(2)
    await expect(rows.filter({hasText:names[0]})).toBeVisible()
    await expect(page.locator('[data-tour="ingredientes-merma-button"]')).toBeVisible()
    await expect(page.locator('[data-tour="ingredientes-merma-button"]')).toBeEnabled()
    await page.locator('[data-tour="ingredientes-merma-button"]').click()
    await expect(page.getByRole("dialog")).toBeVisible()
    await page.keyboard.press("Escape")
    await page.goto("/ingredientes?business="+businesses[1])
    await expect(rows).toHaveCount(1)
    await expect(rows.filter({hasText:names[2]})).toBeVisible()
    await expect(rows.filter({hasText:names[0]})).toHaveCount(0)
  } finally{
    await db.from("ingredients").delete().in("business_id",businesses)
    await db.from("businesses").delete().in("id",businesses)
  }
})
