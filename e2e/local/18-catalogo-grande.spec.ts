/** Synthetic catalogue records, only the isolated local Supabase test database. */
import { createClient } from "@supabase/supabase-js"
import { test, expect, isLocal, localEnv } from "./fixtures"
import { expectNoHorizontalOverflow } from "../helpers"

test("large lists limit initial DOM, retain full search/selection and support mobile",async ({page,errors})=>{
  test.skip(!isLocal(),"Local test backend only")
  const env=localEnv()
  const db=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}})
  const business="e2e-catalog-bounded"
  const id=(prefix:string,i:number)=>business+"-"+prefix+String(i).padStart(3,"0")
  const name=(prefix:string,i:number)=>"Prueba "+prefix+" "+String(i).padStart(3,"0")
  const must=(r:{error:unknown})=>{if(r.error)throw r.error}
  try {
    must(await db.from("businesses").upsert({id:business,owner_id:env.E2E_OWNER_ID,name:"Catálogo de prueba",data:{}}))
    must(await db.from("ingredients").upsert(Array.from({length:105},(_,i)=>({id:id("ing",i),business_id:business,owner_id:env.E2E_OWNER_ID,name:name("Ingrediente",i),category:"VEGETAL",data:{unit:"kilogramos",presentation:"Bolsa",pricing:{netContent:1,purchasePrice:5,pricePerUnit:5}}}))))
    must(await db.from("recipes").upsert(Array.from({length:85},(_,i)=>({id:id("rec",i),business_id:business,owner_id:env.E2E_OWNER_ID,name:name("Receta",i),classification:"Línea caliente (Cuisine chaude)",is_sub_recipe:false,data:{yieldAmount:1,totalCost:5,costPerServing:5,unitPrice:15,ingredients:[{id:"l",ingredientId:id("ing",i),quantity:1,cost:5,unitCost:5}],procedure:["Preparar"],metadata:{updatedAt:new Date(2026,0,i+1).toISOString()}}}))))
    await page.setViewportSize({width:360,height:780})
    await page.goto("/ingredientes?business="+business,{waitUntil:"networkidle"})
    const rows=page.locator("[data-ingredient-row]")
    await expect(rows).toHaveCount(100)
    await expectNoHorizontalOverflow(page)
    await page.getByTestId("ingredients-more-actions").click()
    await page.getByRole("button",{name:"Seleccionar",exact:true}).click()
    await page.getByRole("checkbox",{name:"Elegir todo",exact:true}).click()
    await expect(page.getByText("105 elegidos",{exact:true})).toBeVisible()
    await page.getByRole("button",{name:"Listo",exact:true}).click()
    await page.getByTestId("ingredients-show-more").click()
    await expect(rows).toHaveCount(105)
    await page.getByPlaceholder(/Buscar ingredientes/).fill(name("Ingrediente",104))
    await expect(rows).toHaveCount(1)
    await expect(rows.first()).toContainText(name("Ingrediente",104))
    await page.goto("/mis-recetas?business="+business,{waitUntil:"networkidle"})
    const cards=page.locator("[data-recipe-card]")
    await expect(cards).toHaveCount(80)
    await expectNoHorizontalOverflow(page)
    await page.getByTestId("recipes-show-more").click()
    await expect(cards).toHaveCount(85)
    await page.getByPlaceholder(/Buscar recetas/).fill(name("Receta",0))
    await expect(cards).toHaveCount(1)
    await expect(cards.first()).toContainText(name("Receta",0))
    expect(errors).toEqual([])
  } finally {
    await db.from("recipes").delete().eq("business_id",business)
    await db.from("ingredients").delete().eq("business_id",business)
    await db.from("businesses").delete().eq("id",business)
  }
})
