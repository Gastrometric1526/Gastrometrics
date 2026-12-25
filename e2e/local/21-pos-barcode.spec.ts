import {randomUUID} from "node:crypto"
import {createClient} from "@supabase/supabase-js"
import {test,expect,isLocal,localEnv} from "./fixtures"
import {productRef} from "../../lib/products"

/** Real authenticated POS, catalogue, versioned order and receipt; local backend only. */
test("POS barcode batch: exact menu variant, whole units, no sale, lost acknowledgement does not duplicate",async({page})=>{
 test.skip(!isLocal(),"Synthetic local backend only")
 const env=localEnv(),db=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}})
 const owner=env.E2E_OWNER_ID, business="scan-pos-"+randomUUID(),orderId=randomUUID(),recipe=business+"-recipe",product=business+"-product",menuId=business+"-menu"
 const now=new Date().toISOString(),label="POS scan E2E"
 const must=(r:{error:unknown})=>{if(r.error)throw r.error}
 const code=async(target:Record<string,string>)=>{const r=await page.request.post("/api/barcode/catalog",{data:{op:"ensureInternal",context:"ingredients",businessId:business,...target}});expect(r.status()).toBe(200);return (await r.json()).canonical as string}
 const getOrder=async()=>{const r=await db.from("pos_data").select("data").eq("id",orderId).single();must(r);return r.data!.data}
 try{
  must(await db.from("businesses").insert({id:business,owner_id:owner,name:label,data:{}}))
  must(await db.from("recipes").insert({id:recipe,business_id:business,owner_id:owner,name:"Scan E2E dish",classification:"Línea caliente",is_sub_recipe:false,data:{yieldAmount:1,yieldUnit:"porciones",totalCost:5,costPerServing:5,unitPrice:15,ingredients:[],procedure:["Preparar"]}}))
  must(await db.from("products").insert({id:product,business_id:business,owner_id:owner,name:"Scan E2E drink",data:{kind:"service",price:7,createdAt:now,updatedAt:now}}))
  must(await db.from("menus").insert({id:menuId,business_id:business,owner_id:owner,name:"Scan E2E variant",data:{steps:[{id:"main",name:"Fuerte",order:1}],items:[{id:"item",recipeId:recipe,stepId:"main",section:"fuerte",enabled:true,priceOverride:22}],createdAt:now,updatedAt:now}}))
  must(await db.from("pos_data").insert({id:orderId,business_id:business,owner_id:owner,kind:"order",data:{tableId:null,tableLabel:label,areaName:null,channel:"takeaway",guests:1,waiter:null,openedAt:now,status:"open",items:[],updatedAt:now,rev:1}}))
  const dishCode=await code({recipeId:recipe}),productCode=await code({productId:product})
  const salesBefore=(await db.from("sales_imports").select("id,data").eq("business_id",business)).data
  const inventoryBefore=(await db.from("inventory_items").select("*").eq("business_id",business)).data
  await page.setViewportSize({width:390,height:844})
  await page.goto(`/salon?business=${business}`,{waitUntil:"networkidle"})
  await page.getByRole("button",{name:new RegExp(label)}).click()
  const launch=page.getByTestId("scanner-open-pos")
  await expect(launch).toBeVisible()
  await launch.click()
  const read=async(raw:string)=>{await page.locator("#scanner-code").fill(raw);await page.getByRole("button",{name:"Buscar código",exact:true}).click()}
  await read(dishCode)
  await page.getByRole("button",{name:/Scan E2E dish.*Scan E2E variant/}).click()
  await page.locator("#scanner-qty").fill("0.5")
  await expect(page.getByRole("button",{name:"Siguiente",exact:true})).toBeDisabled()
  await page.locator("#scanner-qty").fill("2")
  await page.getByRole("button",{name:"Siguiente",exact:true}).click()
  await read(productCode)
  await page.locator("#scanner-qty").fill("3")
  await page.getByRole("button",{name:"Finalizar lectura",exact:true}).click()
  await page.getByRole("button",{name:"Confirmar borrador",exact:true}).click()
  await expect.poll(async()=> (await getOrder()).rev).toBe(2)
  await expect(page.getByRole("button",{name:"Confirmar borrador",exact:true})).toHaveCount(0)
  const initial=await getOrder()
  expect(initial.items.map((x:any)=>[x.refId,x.quantity,x.unitPrice,x.status])).toEqual([[recipe,2,22,"new"],[productRef(product),3,7,"new"]])
  // The actual DB commits the next request, but the client loses its response.
  // The original operation receipt must reconcile without adding the units again.
  let dropped=false
  await page.route("**/rest/v1/pos_data*",async route=>{
   if(!dropped&&route.request().method()==="PATCH"&&route.request().postDataJSON()?.sync_attempt_id){
    dropped=true;const response=await route.fetch();expect(response.ok()).toBe(true);await route.abort("failed");return
   }
   await route.continue()
  })
  await launch.click();await read(productCode);await page.locator("#scanner-qty").fill("1")
  await page.getByRole("button",{name:"Finalizar lectura",exact:true}).click();await page.getByRole("button",{name:"Confirmar borrador",exact:true}).click()
  await expect.poll(async()=> (await getOrder()).rev).toBe(3)
  expect(dropped).toBe(true)
  await expect.poll(async()=>{const r=await db.from("pos_sync_receipts").select("revision").eq("order_id",orderId);return r.data?.map(x=>x.revision).sort()}).toEqual([2,3])
  await page.reload({waitUntil:"networkidle"})
  await expect(page.getByRole("button",{name:new RegExp(label)})).toContainText("4 × Scan E2E drink")
  expect((await getOrder()).items.map((x:any)=>[x.refId,x.quantity,x.status])).toEqual([[recipe,2,"new"],[productRef(product),4,"new"]])
  expect((await db.from("sales_imports").select("id,data").eq("business_id",business)).data).toEqual(salesBefore)
  expect((await db.from("inventory_items").select("*").eq("business_id",business)).data).toEqual(inventoryBefore)
  // Billed order cannot be modified by this scanner.
  const billed=await getOrder()
  must(await db.from("pos_data").update({data:{...billed,status:"bill",rev:4}}).eq("id",orderId))
  await page.reload({waitUntil:"networkidle"})
  await page.getByRole("button",{name:new RegExp(label)}).click()
  await expect(page.getByTestId("scanner-open-pos")).toHaveCount(0)
 }finally{
  await db.from("pos_sync_receipts").delete().eq("order_id",orderId)
  await db.from("pos_data").delete().eq("id",orderId)
  await db.from("businesses").delete().eq("id",business)
 }
})
