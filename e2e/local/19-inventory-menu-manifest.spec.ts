/** Real entry points: owner-only replacement, menu-filtered count and persisted
 * print manifest reviewed on a phone. Local Supabase only; synthetic fixtures. */
import { randomUUID } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import { test, expect, isLocal, localEnv, chooseOption } from "./fixtures"

test("menu count + printed manifest + selected recipe replacement keep global stock", async ({page})=>{
  test.skip(!isLocal(),"Local Supabase only")
  const env = localEnv()
  const db=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}})
  const business="test-count-menu-"+randomUUID(), old=business+"-old", fresh=business+"-new", other=business+"-other"
  const first=business+"-r1",second=business+"-r2",menu=business+"-menu"
  const owner_id=env.E2E_OWNER_ID, business_id=business
  const must=(r:{error:unknown})=>{if(r.error) throw r.error}
  const item=(id:string,name:string)=>({id,name,category:"VINOS",business_id,owner_id,data:{unit:"mililitros",presentation:"Botella",originalNetContent:500,pricing:{netContent:500,purchasePrice:100,pricePerUnit:.2}}})
  const recipe=(id:string,name:string,ingredientId:string)=>({id,name,classification:"Barra - Vinos",is_sub_recipe:false,business_id,owner_id,data:{servings:1,yieldAmount:1,yieldUnit:"porciones",ingredients:[{id:id+"-line",ingredientId,name:"Vino original",category:"VINOS",quantity:100,unit:"mililitros",measure:"ml",cost:0,unitCost:.2,costPerMeasure:.2,extension:20}],totalCost:20,costPerServing:20}})
  try {
    must(await db.from("businesses").insert({id:business,name:"Prueba menú conteo",owner_id,data:{}}))
    must(await db.from("ingredients").insert([item(old,"Vino original"),item(fresh,"Vino sustituto"),item(other,"Vino ajeno al menú")]))
    must(await db.from("recipes").insert([recipe(first,"Copa primera",old),recipe(second,"Copa segunda",old)]))
    must(await db.from("menus").insert({id:menu,name:"Menú de prueba",owner_id,business_id,data:{items:[{id:"first",recipeId:first,section:"bebida",enabled:true,stepId:"s"}],steps:[{id:"s",name:"Bebidas",order:0}]}}))
    must(await db.from("inventory_items").insert([old,fresh,other].map((id,index)=>({id,business_id,owner_id,data:{name:["Vino original","Vino sustituto","Vino ajeno al menú"][index],unit:"mililitros",currentStock:500,minStock:0,price:100}}))))
    await page.setViewportSize({width:360,height:780})
    await page.goto("/inventario?business="+business)
    const filter=page.getByTestId("inventory-menu-filter")
    await expect(filter).toBeVisible()
    await chooseOption(page,filter,"Menú de prueba")
    // Desktop table rows and mobile cards coexist in the DOM. Assert the one
    // rendered at this viewport, preserving the exact product ID and name.
    const visibleOriginal = page.locator(`[data-inventory-row="${old}"]:visible`)
    await expect(visibleOriginal).toHaveCount(1)
    await expect(visibleOriginal).toContainText("Vino original")
    await expect(visibleOriginal).toBeVisible()
    await expect(page.locator(`[data-inventory-row="${other}"]`)).toHaveCount(0)
    await page.getByTestId("inventory-actions").click()
    await page.getByTestId("inventory-action-count-sheet").click()
    const print=page.getByRole("dialog")
    await expect(print.getByLabel("Menú",{exact:true})).toHaveValue(menu)
    await expect(print.locator("label").filter({hasText:"Vino original"})).toBeVisible()
    await expect(print.getByText("Vino ajeno al menú",{exact:false})).toHaveCount(0)
    const download=page.waitForEvent("download")
    await print.getByTestId("count-sheet-download").click()
    await download
    const sheets=await db.from("inventory_count_sheets").select("id,rows").eq("business_id",business)
    must(sheets)
    expect(sheets.data?.length).toBe(1)
    const sheet=sheets.data![0]
    expect(sheet.rows.map((r:{id:string})=>r.id)).toEqual([old])
    await expect(print).toBeHidden()
    await page.getByRole("button",{name:"Contar existencias",exact:true}).filter({visible:true}).first().click()
    const count=page.getByRole("dialog")
    await count.getByRole("button",{name:/Siguiente/}).click()
    await count.getByLabel("Código de hoja de conteo").fill(sheet.id)
    await count.getByRole("button",{name:"Cargar hoja",exact:true}).click()
    await expect(count.getByText("Hoja vinculada: 1 productos disponibles")).toBeVisible()
    await count.getByLabel("R00001").fill("0")
    await count.getByRole("button",{name:"Preparar revisión"}).click()
    await count.getByRole("button",{name:/Aplicar cantidades revisadas/}).click()
    await expect(count.locator(`[data-count-mobile-row="${old}"] input`).first()).toHaveValue("0")
    // Nothing is saved until the regular count confirmation.
    const still=await db.from("inventory_items").select("id,data").eq("business_id",business)
    expect(still.data?.every(i=>i.data.currentStock===500)).toBe(true)
    await page.goto("/ingredientes?business="+business)
    const row=page.locator(`[data-ingredient-row="${old}"]:visible`)
    await expect(row).toHaveCount(1)
    await row.getByText("Vino original",{exact:true}).click()
    await page.getByRole("dialog",{name:"Vino original",exact:true}).getByRole("button",{name:"Eliminar ingrediente",exact:true}).click()
    await page.getByRole("dialog",{name:"Confirmar eliminación",exact:true}).getByRole("button",{name:"Reemplazar ingrediente",exact:true}).click()
    const replace=page.getByRole("dialog",{name:"Reemplazar ingrediente",exact:true})
    await expect(replace.locator("select")).toBeVisible()
    await replace.locator("select").selectOption(fresh)
    const secondChoice=replace.locator("label").filter({hasText:"Copa segunda"}).getByRole("checkbox")
    await expect(secondChoice).toBeChecked()
    await secondChoice.click()
    await expect(secondChoice).not.toBeChecked()
    await expect(replace.getByText("1 recetas seleccionadas",{exact:true})).toBeVisible()
    await expect(replace.getByRole("button",{name:"Confirmar reemplazo",exact:true})).toBeEnabled()
    await replace.getByRole("button",{name:"Confirmar reemplazo",exact:true}).click()
    await expect(replace).toBeHidden()
    const changed=await db.from("recipes").select("id,data").eq("business_id",business)
    must(changed)
    expect(changed.data?.find(r=>r.id===first)?.data.ingredients[0].ingredientId).toBe(fresh)
    expect(changed.data?.find(r=>r.id===second)?.data.ingredients[0].ingredientId).toBe(old)
    expect((await db.from("ingredients").select("id").eq("id",old)).data).toHaveLength(1)
  } finally {
    await db.from("businesses").delete().eq("id",business)
  }
})
