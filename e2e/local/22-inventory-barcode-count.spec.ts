/** Real 360px scanner count entry point and final existing Save, against the disposable local DB only. */
import { createClient } from "@supabase/supabase-js"
import { randomUUID } from "node:crypto"
import { test, expect, isLocal, localEnv } from "./fixtures"

test("barcode count stages physical packages, requires duplicate decision and saves stock once",async({page,errors})=>{
  test.skip(!isLocal(),"Local test backend only")
  const env=localEnv(),db=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}})
  const business="e2e-barcode-count", bottle=business+"-bottle", owner=env.E2E_OWNER_ID, presentation=randomUUID(),alias=randomUUID()
  const must=(r:{error:unknown})=>{if(r.error)throw r.error}
  try {
    must(await db.from("businesses").upsert({id:business,owner_id:owner,name:"Conteo por código E2E",data:{}}))
    must(await db.from("ingredients").upsert({id:bottle,business_id:business,owner_id:owner,name:"Botella aceite E2E",category:"ACEITES",data:{unit:"mililitros",presentation:"Botella",originalNetContent:500,pricing:{netContent:450,purchasePrice:100,pricePerUnit:100/450}}}))
    must(await db.from("inventory_items").upsert({id:bottle,business_id:business,owner_id:owner,data:{name:"Botella aceite E2E",unit:"mililitros",currentStock:500,minStock:0,price:100}}))
    must(await db.from("barcode_presentations").insert({id:presentation,owner_id:owner,business_id:business,ingredient_id:bottle,ingredient_key:bottle,label:"Botella de 500 ml",unit:"mililitros",content:500}))
    must(await db.from("barcode_aliases").insert({id:alias,owner_id:owner,business_id:business,entity_type:"ingredient",entity_key:bottle,ingredient_id:bottle,presentation_id:presentation,presentation_key:presentation,kind:"gtin",canonical:"04006381333931"}))
    await page.setViewportSize({width:360,height:780})
    await page.goto("/inventario?business="+business,{waitUntil:"networkidle"})
    await page.getByRole("button",{name:"Contar existencias",exact:true}).filter({visible:true}).first().click()
    await page.getByRole("dialog").getByRole("button",{name:"Siguiente",exact:true}).click()
    const row=page.locator(`[data-count-mobile-row="${bottle}"]`)
    const qty=row.locator("input").first()
    await expect(qty).toHaveValue("")
    const scan=async()=>{
      await page.getByTestId("scanner-open-inventory").click()
      const d=page.getByTestId("scanner-dialog")
      await d.getByLabel("Código manual o lector",{exact:true}).fill("4006381333931")
      await d.getByRole("button",{name:"Buscar código",exact:true}).click()
      await expect(d.getByLabel("Cantidad",{exact:true})).toBeVisible()
      return d
    }
    let d=await scan();await d.getByLabel("Cantidad",{exact:true}).fill("2")
    await d.getByRole("button",{name:"Finalizar lectura",exact:true}).click()
    await d.getByRole("button",{name:"Confirmar borrador",exact:true}).click()
    await expect(d).toHaveCount(0);await expect(qty).toHaveValue("2")
    d=await scan()
    await expect(d.getByRole("button",{name:"Finalizar lectura",exact:true})).toBeDisabled()
    await d.getByRole("button",{name:"Acumular conteo",exact:true}).click()
    await d.getByRole("button",{name:"Finalizar lectura",exact:true}).click()
    await d.getByRole("button",{name:"Confirmar borrador",exact:true}).click()
    await expect(d).toHaveCount(0);await expect(qty).toHaveValue("3")
    expect((await db.from("inventory_items").select("data").eq("id",bottle).single()).data?.data.currentStock).toBe(500)
    await page.getByRole("dialog").getByRole("button",{name:"Revisar conteo",exact:true}).click()
    await page.getByRole("dialog").getByRole("button",{name:"Guardar",exact:true}).click()
    await expect.poll(async()=>{const r=await db.from("inventory_items").select("data").eq("id",bottle).single();must(r);return r.data?.data.currentStock},{timeout:20000}).toBe(1500)
    const snapshot=await db.from("inventory_snapshots").select("id").eq("business_id",business);must(snapshot);expect(snapshot.data).toHaveLength(1)
    expect(errors).toEqual([])
  }finally {
    await db.from("barcode_aliases").delete().eq("business_id",business)
    await db.from("barcode_presentations").delete().eq("business_id",business)
    await db.from("inventory_snapshots").delete().eq("business_id",business)
    await db.from("inventory_items").delete().eq("business_id",business)
    await db.from("ingredients").delete().eq("business_id",business)
    await db.from("businesses").delete().eq("id",business)
  }
})
