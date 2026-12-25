/** Real app / local disposable database. Mock only reservation response to
 * exercise the same contextual UI in six locale/viewport combinations without
 * consuming the shared test account's cross-device cooldown. The route has
 * separate unit tests for actual atomic lock/authorization failures. */
import { randomUUID } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import { test,expect,isLocal,localEnv } from "./fixtures"
import {expectNoHorizontalOverflow} from "../helpers"
import {EMPTY_GUIDANCE,presented} from "../../lib/contextual-guidance/engine"
const query={es:"Merma",en:"Waste",da:"Svind",fr:"Pertes",pt:"Perdas",zh:"损耗"} as const
for(const language of ["es","en","da","fr","pt","zh"] as const)for(const width of [360,1280]){
 test(`contextual guide ${language} ${width}px`,async({page,context,errors},info)=>{
   test.skip(!isLocal(),"Local disposable Supabase only")
   const env=localEnv(),owner=env.E2E_OWNER_ID,admin=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
   const business="test-guide-"+randomUUID()
   try{
    expect((await admin.from("businesses").insert({id:business,owner_id:owner,name:"Synthetic guidance",data:{type:"restaurant"}})).error).toBeNull()
    const rows=[1,2,3].map(n=>({id:business+"-"+n,business_id:business,owner_id:owner,name:"Synthetic ingredient "+n,category:"OTROS",data:{unit:"gramos",presentation:"Bolsa",pricing:{purchasePrice:100,netContent:1000,pricePerUnit:.1},metadata:{createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),version:1}}}))
    expect((await admin.from("ingredients").insert(rows)).error).toBeNull()
    await page.setViewportSize({width,height:width===360?780:900})
    await context.addInitScript(lang=>localStorage.setItem("app_language",lang),language)
    await page.route("**/api/support",r=>r.fulfill({status:200,json:{available:true,conversation:null,messages:[],history:[]}}))
    // Use real DOM and real scoped ingredient data, only claim response is synthetic.
    let claims=0
    await page.route("**/api/account/contextual-guidance",r=>{
      const body=r.request().postDataJSON()
      if(body.op==="claim"){
        claims++;const at=Date.now();expect(body.id).toBe("ingredientes-06")
        return r.fulfill({status:200,json:{ok:true,shownAt:at,state:presented(EMPTY_GUIDANCE,body.id,at)}})
      }
      return r.fulfill({status:200,json:{ok:true}})
    })
    await page.goto("/ingredientes?business="+business)
    await page.waitForFunction(lang=>document.documentElement.lang===lang,language)
    await expect(page.locator('[data-tour="ingredientes-merma-button"]')).toBeVisible()
    // Manual help remains reachable even with automatic tips disabled.
    await page.locator("[data-support-fab]").click()
    await expect(page.getByTestId("guidance-catalog")).toBeVisible()
    await page.locator('[role="dialog"] input').first().fill(query[language])
    const guide=page.locator('[data-guide-id="ingredientes-06"]')
    await expect(guide).toBeVisible()
    // Open one guide, not the complete ingredients/onboarding tour.
    await guide.click()
    const tour=page.locator("[data-tour-overlay]")
    await expect(tour).toBeVisible()
    await expectNoHorizontalOverflow(page)
    await expect(tour.locator("button").first()).toBeVisible()
    await page.screenshot({path:info.outputPath("contextual-section-visible.png")})
    await tour.locator("button").first().click()
    await expect(tour).toHaveCount(0)
    expect(new URL(page.url()).searchParams.get("business")).toBe(business)
    expect(await page.evaluate(()=>localStorage.getItem("tour_completed_ingredientes"))).toBe("true")
    // Repeat the same exact manual section; completion of a section must not change the full tour.
    await page.locator("[data-support-fab]").click()
    await page.locator('[role="dialog"] input').first().fill(query[language])
    await expect(guide).toBeVisible();await guide.click();await expect(tour).toBeVisible()
    await tour.locator("button").first().click();await expect(tour).toHaveCount(0)
    expect(claims).toBe(0)
    expect(errors).toEqual([])
   }finally{await admin.from("businesses").delete().eq("id",business)}
 })
}

test("one quiet suggestion after a verified ingredient milestone, then no repeats",async({page,context,errors},info)=>{
 test.skip(!isLocal(),"Local disposable Supabase only")
 const env=localEnv(),owner=env.E2E_OWNER_ID,admin=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
 const business="test-guide-auto-"+randomUUID()
 try{
  expect((await admin.from("businesses").insert({id:business,owner_id:owner,name:"Synthetic quiet guide",data:{type:"restaurant"}})).error).toBeNull()
  expect((await admin.from("ingredients").insert([1,2,3].map(n=>({id:business+"-"+n,business_id:business,owner_id:owner,name:"Synthetic item "+n,category:"OTROS",data:{unit:"gramos",presentation:"Bolsa",pricing:{purchasePrice:100,netContent:1000,pricePerUnit:.1}}})))).error).toBeNull()
  let claims=0,finished=0
  await page.route("**/api/support",r=>r.fulfill({status:200,json:{available:true,conversation:null,messages:[],history:[]}}))
  await page.route("**/api/account/contextual-guidance",r=>{
   const body=r.request().postDataJSON();if(body.op==="claim"){
    claims++;expect(body.id).toBe("ingredientes-06");const at=Date.now();return r.fulfill({status:200,json:{ok:true,shownAt:at,state:presented(EMPTY_GUIDANCE,body.id,at)}})
   }
   if(body.op==="finish")finished++
   return r.fulfill({status:200,json:{ok:true}})
  })
  await page.clock.install({time:new Date()})
  await page.goto("/ingredientes?business="+business)
  await expect(page.locator('[data-tour="ingredientes-merma-button"]')).toBeVisible()
  await page.evaluate(id=>{
    localStorage.removeItem("gm_hints_off");localStorage.removeItem("gm_attention_v1")
    localStorage.removeItem("gm_invites:"+id);localStorage.removeItem("gm_contextual_local:"+id)
    window.dispatchEvent(new CustomEvent("gm:contextual-guidance:changed",{detail:{userId:id}}))
  },owner)
  await expect(page.getByTestId("contextual-tip")).toHaveCount(0)
  await page.clock.fastForward(150_000)
  const tip=page.getByTestId("contextual-tip")
  await expect(tip).toBeVisible()
  await expect(tip).toContainText("¿Estás tomando en cuenta la merma?")
  await expect(page.locator("[data-tour-overlay]")).toHaveCount(0)
  expect(claims).toBe(1)
  await page.screenshot({path:info.outputPath("contextual-tip-desktop.png")})
  await page.setViewportSize({width:360,height:780})
  await tip.locator('button').first().click()
  await expect(tip).toContainText("¿Estás tomando en cuenta la merma?")
  await expectNoHorizontalOverflow(page)
  await page.screenshot({path:info.outputPath("contextual-tip-mobile.png")})
  await tip.getByRole("button",{name:"Ahora no",exact:true}).first().click()
  await expect(tip).toHaveCount(0)
  await page.clock.fastForward(180_000)
  expect(claims).toBe(1);expect(finished).toBe(1)
  expect(errors).toEqual([])
 }finally{await admin.from("businesses").delete().eq("id",business)}
})

for(const populated of [true,false])test(`manual guide navigates within selected business and uses an enabled control or exact help fallback: populated=${populated}`,async({page,errors},info)=>{
 test.skip(!isLocal(),"Local disposable Supabase only")
 const env=localEnv(),owner=env.E2E_OWNER_ID,admin=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
 const business="test-guide-route-"+randomUUID()
 try{
  expect((await admin.from("businesses").insert({id:business,owner_id:owner,name:"Synthetic route guide",data:{type:"restaurant"}})).error).toBeNull()
  if(populated)expect((await admin.from("ingredients").insert({id:business+"-ing",owner_id:owner,business_id:business,name:"Synthetic ingredient for guided waste",category:"VEGETAL",data:{unit:"gramos",presentation:"Bolsa",pricing:{purchasePrice:100,netContent:1000,pricePerUnit:.1}}})).error).toBeNull()
  await page.route("**/api/support",r=>r.fulfill({status:200,json:{available:true,conversation:null,messages:[],history:[]}}))
  await page.goto("/mis-recetas?business="+business)
  await page.locator("[data-support-fab]").click()
  await page.locator('[role="dialog"] input').first().fill("Merma")
  await page.locator('[data-guide-id="ingredientes-06"]').click()
  const guide=page.getByTestId("guidance-focused")
  await expect(guide).toBeVisible()
  await guide.getByRole("button",{name:"Ver en pantalla",exact:true}).click()
  await expect(page).toHaveURL(new RegExp("/ingredientes\\?"))
  const target=page.locator('[data-tour="ingredientes-merma-button"]')
  const tour=page.locator("[data-tour-overlay]")
  if(populated){
   await expect(target).toBeEnabled()
   await expect(tour).toBeVisible({timeout:12_000})
   await page.screenshot({path:info.outputPath("contextual-section-visible.png")})
   await tour.locator("button").first().click()
   await expect(tour).toHaveCount(0)
  }else{
   // In an empty catalogue the actual Merma control is disabled.
   // That is not a bug and the guide must NEVER highlight it as usable.
   await expect(target).toBeDisabled()
   await expect(guide).toBeVisible({timeout:12_000})
   await expect(guide).toContainText("Merma")
   await expect(tour).toHaveCount(0)
   await page.screenshot({path:info.outputPath("contextual-section-visible.png")})
  }
  expect(new URL(page.url()).searchParams.get("business")).toBe(business)
  expect(await page.evaluate(()=>localStorage.getItem("tour_completed_ingredientes"))).toBe("true")
  expect(errors).toEqual([])
 }finally{await admin.from("businesses").delete().eq("id",business)}
})

for(const planned of [false,true])test(`MEP suggestion uses verified scope, existing plan=${planned}`,async({page,errors},info)=>{
 test.skip(!isLocal(),"Local disposable Supabase only")
 const env=localEnv(),owner=env.E2E_OWNER_ID,db=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
 const business="test-guide-mep-"+randomUUID(),recipe=business+"-r",menu=business+"-m",ingredient=business+"-i"
 try{
  expect((await db.from("businesses").insert({id:business,owner_id:owner,name:"Synthetic kitchen",data:{type:"restaurant"}})).error).toBeNull()
  expect((await db.from("ingredients").insert({id:ingredient,owner_id:owner,business_id:business,name:"Synthetic produce",category:"VEGETAL",data:{unit:"gramos",pricing:{netContent:1000,purchasePrice:100,pricePerUnit:.1}}})).error).toBeNull()
  expect((await db.from("recipes").insert({id:recipe,owner_id:owner,business_id:business,name:"Synthetic main",classification:"Plato fuerte",data:{servings:1,yieldAmount:1,yieldUnit:"porciones",totalCost:20,costPerServing:20,ingredients:[{id:"l",ingredientId:ingredient,name:"Synthetic produce",category:"VEGETAL",quantity:200,unit:"gramos",measure:"g",cost:20,unitCost:.1,costPerMeasure:.1}]}})).error).toBeNull()
  expect((await db.from("menus").insert({id:menu,owner_id:owner,business_id:business,name:"Synthetic menu",data:{items:[{id:"first",recipeId:recipe,section:"fuerte",enabled:true,stepId:"s"}],steps:[{id:"s",name:"Principal",order:0}]}})).error).toBeNull()
  const day=new Date().toISOString().slice(0,10)
  if(planned)expect((await db.from("pos_data").insert({id:business+"::mep",business_id:business,owner_id:owner,kind:"config",data:{areas:{},menus:{[menu]:{days:{[day]:{[recipe]:1}},extras:[]}}}})).error).toBeNull()
  let claims=0
  await page.route("**/api/support",r=>r.fulfill({status:200,json:{available:true,conversation:null,messages:[],history:[]}}))
  await page.route("**/api/account/contextual-guidance",r=>{
   const body=r.request().postDataJSON();if(body.op==="claim"){
    claims++;expect(body.id).toBe("menus-04");const at=Date.now();return r.fulfill({status:200,json:{ok:true,shownAt:at,state:presented(EMPTY_GUIDANCE,body.id,at)}})
   }
   return r.fulfill({status:200,json:{ok:true}})
  })
  await page.clock.install({time:new Date()})
  const read=page.waitForResponse(r=>r.url().includes("/rest/v1/pos_data")&&r.url().includes("mep")&&r.request().method()==="GET")
  await page.goto("/menus?business="+business)
  await expect(page.locator('[data-tour="menus-mep"]').first()).toBeVisible()
  expect((await read).ok()).toBe(true)
  await page.waitForTimeout(300)
  await page.evaluate(id=>{
   for(const k of ["gm_hints_off","gm_attention_v1","gm_invites:"+id,"gm_contextual_local:"+id])localStorage.removeItem(k)
   window.dispatchEvent(new CustomEvent("gm:contextual-guidance:changed",{detail:{userId:id}}))
  },owner)
  await page.clock.fastForward(160_000)
  if(planned){await expect(page.getByTestId("contextual-tip")).toHaveCount(0);expect(claims).toBe(0)}
  else{
   const tip=page.getByTestId("contextual-tip");await expect(tip).toBeVisible()
   await expect(tip).toContainText("¿Ya preparaste tu mise en place?")
   expect(claims).toBe(1)
   await page.screenshot({path:info.outputPath("contextual-tip-desktop.png")})
   await tip.getByRole("button",{name:"Ahora no",exact:true}).first().click()
   await page.clock.fastForward(180_000);expect(claims).toBe(1)
  }
  expect(errors).toEqual([])
 }finally{await db.from("businesses").delete().eq("id",business)}
})

for(const outstanding of [false,true])test(`POS contextual help only with confirmed prior-day sale and no outstanding order: ${outstanding}`,async({page,errors},info)=>{
 test.skip(!isLocal(),"Local disposable Supabase only")
 const env=localEnv(),owner=env.E2E_OWNER_ID,db=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
 const business="test-guide-pos-"+randomUUID(),recipe=business+"-r",ticket="pos-"+business+"-01-1",yesterday=new Date(Date.now()-86400_000).toISOString()
 try{
  expect((await db.from("businesses").insert({id:business,owner_id:owner,name:"Synthetic POS restaurant",data:{type:"restaurant"}})).error).toBeNull()
  expect((await db.from("recipes").insert({id:recipe,owner_id:owner,business_id:business,name:"Synthetic booked dish",classification:"Plato fuerte",data:{servings:1,yieldAmount:1,yieldUnit:"porciones",totalCost:20,costPerServing:20,unitPrice:50,ingredients:[]}})).error).toBeNull()
  expect((await db.from("sales_imports").insert({id:business+"-day",owner_id:owner,business_id:business,data:{businessId:business,fileName:"Synthetic POS sale",importedAt:yesterday,periodStart:yesterday,periodEnd:yesterday,totalRevenue:50,totalTheoreticalCost:20,lineCount:1,unmatchedDishNames:[],source:"manual",tickets:[{id:ticket,pos:true,channel:"dine_in",table:null,guests:1,time:null,waiter:null,payment:"card",discount:0,tip:0}],lines:[{id:"l",rawDishName:"Synthetic booked dish",recipeId:recipe,ticketId:ticket,quantity:1,unitPrice:50,revenue:50,theoreticalCost:20,date:yesterday}]}})).error).toBeNull()
  if(outstanding)expect((await db.from("pos_data").insert({id:business+"::order::open",business_id:business,owner_id:owner,kind:"order",data:{tableId:null,tableLabel:"Synthetic open order",areaName:null,channel:"takeaway",guests:1,waiter:null,openedAt:new Date().toISOString(),status:"open",items:[],updatedAt:new Date().toISOString(),rev:1}})).error).toBeNull()
  let claims=0
  await page.route("**/api/support",r=>r.fulfill({status:200,json:{available:true,conversation:null,messages:[],history:[]}}))
  await page.route("**/api/account/contextual-guidance",r=>{
   const body=r.request().postDataJSON();if(body.op==="claim"){
    claims++;expect(body.id).toBe("salon-05");const at=Date.now();return r.fulfill({status:200,json:{ok:true,shownAt:at,state:presented(EMPTY_GUIDANCE,body.id,at)}})
   }
   return r.fulfill({status:200,json:{ok:true}})
  })
  await page.clock.install({time:new Date()})
  await page.goto("/ventas?business="+business)
  await expect(page.locator('[data-tour="ventas-open-pos"]')).toBeVisible()
  await expect(page.locator('[data-tour="ventas-history"]')).toBeVisible()
  await page.evaluate(({id,scope})=>{
   for(const k of ["gm_hints_off","gm_attention_v1","gm_invites:"+id,"gm_contextual_local:"+id])localStorage.removeItem(k)
   const now=Date.now()
   localStorage.setItem("gm_guidance_facts:"+id+":"+scope,JSON.stringify(Object.fromEntries(["ventas-04","ventas-09","ventas-10"].map(g=>["guide-opened:"+g,now]))))
   window.dispatchEvent(new CustomEvent("gm:contextual-guidance:changed",{detail:{userId:id}}))
  },{id:owner,scope:business})
  const check=page.waitForResponse(r=>r.url().includes("/rest/v1/pos_data")&&r.request().method()==="HEAD")
  await page.clock.fastForward(160_000)
  expect((await check).ok()).toBe(true)
  if(outstanding){await expect(page.getByTestId("contextual-tip")).toHaveCount(0);expect(claims).toBe(0)}
  else{
   const tip=page.getByTestId("contextual-tip");await expect(tip).toBeVisible()
   await expect(tip).toContainText("Tu primer pedido está listo");expect(claims).toBe(1)
   await page.screenshot({path:info.outputPath("contextual-tip-desktop.png")})
   await tip.getByRole("button",{name:"Ahora no",exact:true}).first().click()
   await page.clock.fastForward(180_000);expect(claims).toBe(1)
  }
  expect(errors).toEqual([])
 }finally{await db.from("businesses").delete().eq("id",business)}
})
