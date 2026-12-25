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

test.describe("desktop real recipe and catering",()=>{
  test.use({viewport:{width:1280,height:900},video:{mode:"on",size:{width:1280,height:900}}})
  test("R01 ficha real: crear, costear y guardar",async({page},ti)=>{
    const client=db();must(await client.from("ingredients").upsert([ingredient("social-harina","Harina de trigo",100,1000,"gramos"),ingredient("social-tomate","Tomate",50,1000,"gramos")]))
    await open(page,"/ficha-tecnica")
    await fill(page,"#name","Base de pizza con tomate")
    await chooseOption(page,page.locator("#classification"),"Línea caliente");await pause(page)
    await fill(page,"#yieldAmount","1")
    await setLine(page,0,"Harina de trigo","200")
    if(await lineRows(page).count()<2)await page.locator('[data-journey="ficha-add-line"]').click()
    await setLine(page,1,"Tomate","100")
    const summary=page.locator('[data-tour="ficha-summary"]');await summary.scrollIntoViewIfNeeded();await expect(summary).toContainText("25.00");await expect(summary).toContainText("85.00");await pause(page,2400)
    await page.locator('[data-journey="ficha-save-btn"]').click();await expect(page.getByText("«Base de pizza con tomate» se guardó en Mis Recetas").first()).toBeVisible({timeout:20000});await pause(page,1800)
    const stored=await client.from("recipes").select("data").eq("owner_id",owner).eq("name","Base de pizza con tomate").single();must(stored);expect(stored.data?.data.totalCost).toBeCloseTo(25)
    proof(ti,{flow:"actual recipe creation and persisted cost",currency:"HNL",ingredientCost:25,suggestedPrice:85,recipeSaved:true});
  })
  test("R03 ficha PAX real a 80 y lista MEP persistida",async({page},ti)=>{
    const client=db(),rid="social-masa-catering",mid="social-menu-catering",now=time()
    must(await client.from("ingredients").upsert([ingredient("social-harina","Harina de trigo",100,1000,"gramos"),ingredient("social-huevo","Huevos",100,20,"unidad")]))
    const recipe={id:rid,owner_id:owner,business_id:null,name:"Masa para catering",classification:"Línea caliente (Cuisine chaude)",is_sub_recipe:false,data:{plate:"CATERING",servings:4,yieldAmount:4,yieldUnit:"porciones",ingredients:[{id:"l1",ingredientId:"social-harina",name:"Harina de trigo",quantity:400,unit:"gramos",measure:"g",unitCost:.1,extension:40},{id:"l2",ingredientId:"social-huevo",name:"Huevos",quantity:4,unit:"unidad",measure:"un",unitCost:5,extension:20}],procedure:["Mezclar y preparar"],totalCost:60,costPerServing:15,unitPrice:50,metadata:{createdAt:now,updatedAt:now,version:1}}}
    must(await client.from("recipes").upsert(recipe))
    must(await client.from("menus").upsert({id:mid,owner_id:owner,business_id:null,name:"Evento 80 invitados",data:{name:"Evento 80 invitados",plannedServings:80,steps:[{id:"s1",name:"Plato Fuerte",order:1}],items:[{id:"i1",recipeId:rid,stepId:"s1",section:"fuerte",enabled:true}],createdAt:now,updatedAt:now}}))
    await open(page,`/ficha-tecnica/${rid}?business=main&mode=edit`)
    await expect(page.locator("#yieldAmount")).toHaveValue("4");await fill(page,"#paxModifier","80");const table=page.locator('[data-tour="ficha-ingredients-table"]');await table.scrollIntoViewIfNeeded();await expect(table).toContainText("8000.0");await expect(table).toContainText("80.0");await pause(page,2400)
    // The preview does not overwrite the base recipe; menu quantity is separate and verified.
    await open(page,`/mep?menu=${mid}`)
    await page.locator('[data-mep-day]').nth(1).click();await pause(page)
    await page.getByTestId("mep-day-choose").click();const row=page.locator(`[data-mep-day-row="dish:${rid}"]`);await row.getByRole("checkbox").click();await expect(row.getByRole("textbox")).toHaveValue("80");await pause(page,1600)
    await page.getByTestId("mep-day-save").click();await expect(page.locator(`[data-mep-toggle="dish:${rid}"]`)).toBeVisible();await expect(page.getByText("80 porciones")).toBeVisible();await pause(page,2500)
    const mep=await client.from("pos_data").select("data").eq("id",`main:${owner}::mep`).single();must(mep);expect(mep.data?.data.menus?.[mid]).toBeTruthy();const unchanged=await client.from("recipes").select("data").eq("id",rid).single();must(unchanged);expect(unchanged.data?.data.yieldAmount).toBe(4)
    proof(ti,{flow:"PAX preview 4 to 80 then save 80 portions on day MEP",baseYield:4,scaledYield:80,flourGrams:8000,eggs:80,persistedMEP:true,baseRecipeUnchanged:true});
  })
})

test.describe("mobile actual operations",()=>{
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
    await open(page,`/salon?business=${biz}`);const table=page.getByRole("button",{name:"Mesa 1",exact:true});await expect(table).toBeVisible({timeout:20000});await pause(page,1200);await table.click();await pause(page,1200)
    const screen=page.locator('[data-pos-order-screen]');await expect(screen).toBeVisible();await screen.getByRole("button",{name:"Agregar 1 Hamburguesa clásica",exact:true}).click();await pause(page)
    await screen.getByRole("button",{name:/Ver la cuenta \(1\)/}).click();await pause(page,1400);await screen.getByRole("button",{name:"Mandar a cocina (1)",exact:true}).click();await pause(page,1400)
    await screen.getByRole("button",{name:"Volver",exact:true}).click();await expect(screen).toBeHidden();await page.locator('#salon-tab-cocina').click();const kitchen=page.locator('[data-tour="salon-kitchen"]');await expect(kitchen).toContainText("Hamburguesa clásica");await pause(page,2500)
    const orders=await client.from("pos_data").select("data").eq("business_id",biz).eq("kind","order");must(orders);expect(orders.data).toHaveLength(1);const items=orders.data![0].data.items;expect(items).toHaveLength(1);expect(items[0].refId).toBe(rid);expect(items[0].status).toBe("sent");expect(items[0].quantity).toBe(1)
    const sales=await client.from("sales_imports").select("id").eq("business_id",biz);must(sales);expect(sales.data).toHaveLength(0)
    proof(ti,{flow:"mobile POS table 1 add and send genuine kitchen order",recipe:"Hamburguesa clásica",quantity:1,kitchenStatus:"sent",persisted:true,checkoutPerformed:false,customerData:false});
  })
})
