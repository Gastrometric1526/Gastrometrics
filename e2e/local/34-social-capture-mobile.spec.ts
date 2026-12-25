/** Direct browser recordings of released application code, disposable CI-only data.
 * No production access, no payment, no secrets in output, no mocked UI. */
import { createClient } from "@supabase/supabase-js"
import { test,expect,chooseOption,closeOpenSelects,isLocal,localEnv,restrictCaptureNetwork } from "./fixtures"
import type { Page,TestInfo } from "@playwright/test"
import fs from "node:fs"

const env=localEnv(),owner=env.E2E_OWNER_ID
const db=()=>createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
const must=(r:{error:unknown})=>{if(r.error)throw r.error}
const time=()=>new Date().toISOString()
const pause=(page:Page,ms=850)=>page.waitForTimeout(ms)
const proof=(ti:TestInfo,detail:Record<string,unknown>)=>fs.writeFileSync(ti.outputPath("proof.json"),JSON.stringify({syntheticOnly:true,sourceRelease:"e77775c0869756528120fc3a7dae72fd7ed3a422",actualUserInterface:true,...detail},null,2))
const ingredient=(id:string,name:string,price:number,content:number,unit:string,business_id:string|null=null)=>({id,owner_id:owner,business_id,name,category:"OTROS",data:{unit,presentation:"Caja",pricing:{purchasePrice:price,netContent:content,pricePerUnit:price/content},createdAt:time(),updatedAt:time()}})
const lineRows=(page:Page)=>page.locator('[data-tour="ficha-ingredients-table"] tbody tr')
async function open(page:Page,url:string){await page.goto(url,{waitUntil:"networkidle"});await pause(page,800)}
async function fill(page:Page,selector:string,value:string){const x=page.locator(selector);await x.scrollIntoViewIfNeeded();await x.fill(value);await pause(page)}
async function setLine(page:Page,index:number,name:string,quantity:string){
  const row=lineRows(page).nth(index),trigger=row.locator("td").nth(2).locator("button"),search=page.getByPlaceholder("Buscar ingrediente…")
  await expect(async()=>{await closeOpenSelects(page);await trigger.evaluate(el=>el.scrollIntoView({block:"center"}));await trigger.click({timeout:3000});await expect(search).toBeVisible({timeout:2000})}).toPass({timeout:15000})
  await search.fill(name);await pause(page,550);await page.getByRole("option",{name:new RegExp(name)}).first().click();await expect(search).toBeHidden();await expect(trigger).toContainText(name)
  await row.locator("td").nth(3).locator("input").first().fill(quantity);await pause(page)
}
test.beforeEach(async({context})=>{test.skip(!isLocal()||process.env.GM_SOCIAL_CAPTURE!=="1","Disposable local capture only");await restrictCaptureNetwork(context)})

test.use({viewport:{width:430,height:932},deviceScaleFactor:1,isMobile:true,hasTouch:true,video:{mode:"on",size:{width:430,height:932}}})
  test("R02 merma real: cambiar rendimiento de 10 a 7.5 kg",async({page},ti)=>{
    const client=db(),biz="social-merma-demo",iid="social-carrot",p=400
    must(await client.from("businesses").upsert({id:biz,owner_id:owner,name:"Cocina demo",data:{}}));must(await client.from("ingredients").upsert(ingredient(iid,"Zanahoria",p,10,"kilogramos",biz)))
    await open(page,`/ingredientes?business=${biz}`);await expect(page.locator("[data-ingredient-row]").filter({hasText:"Zanahoria"})).toBeVisible();await pause(page)
    await page.locator('[data-tour="ingredientes-merma-button"]').click();await expect(page.locator('[data-journey="merma-dialog"]')).toBeVisible();await pause(page)
    const master=page.locator("#master-merma");if(await master.getAttribute("aria-checked")!=="true")await master.click();await pause(page)
    await page.locator('[data-journey="merma-custom"]').click();await pause(page)
    const pct=page.locator('[data-journey="merma-value"] input');await pct.fill("25");await pct.blur();await expect(page.locator('[data-journey="merma-table"]')).toContainText("7.5");await pause(page,2400)
    await page.locator('[data-journey="merma-save"]').click();await expect(page.locator('[data-journey="merma-dialog"]')).toBeHidden({timeout:20000});await pause(page,1800)
    await expect.poll(async()=>{const r=await client.from("ingredients").select("data").eq("id",iid).single();must(r);return r.data?.data.pricing?.netContent}).toBe(7.5)
    const r=await client.from("ingredients").select("data").eq("id",iid).single();must(r);expect(r.data?.data.pricing.pricePerUnit).toBeCloseTo(400/7.5);expect(r.data?.data.merma.customPercentage).toBe(25)
    proof(ti,{flow:"mobile custom yield waste persisted",currency:"HNL",originalKg:10,netKg:7.5,pricePaid:400,costPerUsableKg:400/7.5,merma:25,persisted:true});
  })
  test("R04 salón real: mesa, comanda y cocina",async({page},ti)=>{
    const client=db(),biz="social-pos-demo",rid="social-hamburguesa",now=time()
    must(await client.from("businesses").upsert({id:biz,owner_id:owner,name:"Restaurante demo",data:{}}));must(await client.from("recipes").upsert({id:rid,business_id:biz,owner_id:owner,name:"Hamburguesa clásica",classification:"Línea caliente (Cuisine chaude)",is_sub_recipe:false,data:{plate:"INDIVIDUAL",servings:1,yieldAmount:1,yieldUnit:"porciones",totalCost:50,costPerServing:50,unitPrice:160,ingredients:[],procedure:["Preparar"],metadata:{createdAt:now,updatedAt:now,version:1}}}))
    await open(page,`/salon?business=${biz}`);const table=page.locator('button[aria-label="Mesa 1"]');await expect(table).toBeVisible({timeout:20000});await pause(page,1200);await table.click();await pause(page,1200)
    const screen=page.locator('[data-pos-order-screen]');await expect(screen).toBeVisible();await screen.getByRole("button",{name:"Agregar 1 Hamburguesa clásica",exact:true}).click();await pause(page)
    await screen.getByRole("button",{name:/Ver la cuenta \(1\)/}).click();await pause(page,1400);await screen.getByRole("button",{name:"Mandar a cocina (1)",exact:true}).click();await pause(page,1400)
    await screen.getByRole("button",{name:"Volver",exact:true}).click();await expect(screen).toBeHidden();await page.locator('#salon-tab-cocina').click();const kitchen=page.locator('[data-tour="salon-kitchen"]');await expect(kitchen).toContainText("Hamburguesa clásica");await pause(page,2500)
    await expect.poll(async()=>{const out=await client.from("pos_data").select("data").eq("business_id",biz).eq("kind","order");must(out);return out.data?.[0]?.data?.items?.[0]?.status},{timeout:20000}).toBe("sent");const orders=await client.from("pos_data").select("data").eq("business_id",biz).eq("kind","order");must(orders);expect(orders.data).toHaveLength(1);const items=orders.data![0].data.items;expect(items).toHaveLength(1);expect(items[0].refId).toBe(rid);expect(items[0].status).toBe("sent");expect(items[0].quantity).toBe(1)
    const sales=await client.from("sales_imports").select("id").eq("business_id",biz);must(sales);expect(sales.data).toHaveLength(0)
    proof(ti,{flow:"mobile POS table 1 add and send genuine kitchen order",recipe:"Hamburguesa clásica",quantity:1,kitchenStatus:"sent",persisted:true,checkoutPerformed:false,customerData:false});
  })
