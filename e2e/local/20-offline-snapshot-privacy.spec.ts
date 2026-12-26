import { randomUUID } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import { test,expect,isLocal,localEnv,signIn } from "./fixtures"

test("offline snapshot API is owner-only and returns only operational fields; no-store",async({page,browser})=>{
  test.skip(!isLocal(),"Local Supabase only")
  const env=localEnv(),id="offline-"+randomUUID(), rid=randomUUID(),uid=env.E2E_OWNER_ID,member=env.E2E_SECOND_ID
  const admin=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}})
  const second=await browser.newContext({storageState:{cookies:[],origins:[]}})
  try{
    expect((await admin.from("businesses").insert({id,owner_id:uid,name:"Offline test",data:{}})).error).toBeNull()
    expect((await admin.from("business_members").insert({business_id:id,user_id:member})).error).toBeNull()
    expect((await admin.from("recipes").insert({id:rid,business_id:id,owner_id:uid,name:"Offline recipe",classification:"Hot",data:{yieldAmount:2,yieldUnit:"porciones",totalCost:987654,ingredients:[{name:"Carrot",quantity:20,unit:"g",notes:"SECRET-SNAPSHOT-TEST",unitCost:123}]}})).error).toBeNull()
    await page.goto("/dashboard")
    const own=await page.request.get("/api/account/offline-snapshot?business="+id)
    expect(own.ok()).toBeTruthy()
    expect(own.headers()["cache-control"]).toContain("no-store")
    const result=await own.json()
    expect(result).toMatchObject({userId:uid,businessId:id,recipes:[{name:"Offline recipe",ingredients:[{name:"Carrot",quantity:20,unit:"g"}]}]})
    expect(JSON.stringify(result)).not.toMatch(/SECRET-SNAPSHOT-TEST|987654|unitCost|totalCost/)
    const memberPage=await second.newPage()
    await signIn(memberPage,env.E2E_SECOND_EMAIL,env.E2E_SECOND_PASSWORD)
    const forbidden=await memberPage.request.get("/api/account/offline-snapshot?business="+id)
    expect(forbidden.status()).toBe(403)
    expect(await forbidden.json()).toEqual({error:"forbidden"})
  }finally{
    await second.close()
    await admin.from("businesses").delete().eq("id",id)
  }
})

test("owner opts in, unlocks actual stock read-only offline; wrong tenant and finance never show snapshot",async({page,context})=>{
  test.skip(!isLocal(),"Local Supabase only")
  const env=localEnv(),id=randomUUID(),uid=env.E2E_OWNER_ID,phrase="Offline test secret phrase!"
  const admin=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}})
  try{
    expect((await admin.from("inventory_items").insert({id,owner_id:uid,business_id:null,data:{name:"Synthetic offline stock",currentStock:25,unit:"kg",price:987654}})).error).toBeNull()
    await page.goto("/dashboard")
    await expect(page.getByTestId("offline-snapshot-card")).toHaveCount(0)
    await expect(page.getByTestId("offline-snapshot-switch")).toHaveCount(0)
    await page.getByTestId("sidebar-settings").click()
    await page.locator("#settings-tab-account").click()
    const card=page.getByTestId("offline-snapshot-settings")
    const toggle=page.getByTestId("offline-snapshot-switch")
    await expect(card).toBeVisible()
    await expect(toggle).not.toBeChecked()
    await toggle.click()
    await expect(toggle).not.toBeChecked()
    await expect(card.getByRole("button",{name:"Guardar copia cifrada",exact:true})).toBeDisabled()
    await card.getByLabel("Frase secreta (12 caracteres mínimo)").fill("short")
    await card.getByLabel("Repite la frase").fill("short")
    await expect(card.getByRole("button",{name:"Guardar copia cifrada",exact:true})).toBeDisabled()
    await card.getByRole("button",{name:"Cancelar",exact:true}).click()
    await expect(card.getByLabel("Frase secreta (12 caracteres mínimo)")).toHaveCount(0)
    const activate=async()=>{
      await toggle.click()
      await card.getByLabel("Frase secreta (12 caracteres mínimo)").fill(phrase)
      await card.getByLabel("Repite la frase").fill(phrase)
      await card.getByRole("button",{name:"Guardar copia cifrada",exact:true}).click()
      await expect(toggle).toBeChecked()
      await expect(card).toContainText("La copia está lista hasta")
      await expect(card.getByLabel("Frase secreta (12 caracteres mínimo)")).toHaveCount(0)
    }
    await activate()
    await card.getByRole("button",{name:"Renovar copia",exact:true}).click()
    await expect(toggle).toBeChecked()
    await expect(card.getByLabel("Frase secreta (12 caracteres mínimo)")).toHaveValue("")
    await card.getByRole("button",{name:"Cancelar",exact:true}).click()
    await expect(toggle).toBeChecked()
    await toggle.click()
    await expect(toggle).not.toBeChecked()
    await expect(card).not.toContainText("La copia está lista hasta")
    expect((await admin.from("inventory_items").select("id").eq("id",id).single()).data?.id).toBe(id)
    await activate()
    await page.waitForFunction(()=>navigator.serviceWorker.controller!==null)
    await context.setOffline(true)
    await page.goto("/inventario")
    const snapshot=page.locator("#offline-private-snapshot")
    await expect(snapshot).toBeVisible()
    await snapshot.getByLabel("Frase secreta").fill("Incorrect secret phrase!")
    await snapshot.getByRole("button",{name:"Desbloquear"}).click()
    await expect(snapshot).toContainText("No se pudo desbloquear")
    await snapshot.getByLabel("Frase secreta").fill(phrase)
    await snapshot.getByRole("button",{name:"Desbloquear"}).click()
    await expect(snapshot).toContainText("Synthetic offline stock")
    await expect(snapshot).toContainText("25 kg")
    await expect(snapshot).not.toContainText("987654")
    await page.goto("/ventas")
    await expect(page.locator("#offline-private-snapshot")).toHaveCount(0)
    await page.goto("/inventario?business=wrong-business")
    await expect(page.locator("#offline-private-snapshot")).toHaveCount(0)
  }finally{
    await context.setOffline(false)
    await admin.from("inventory_items").delete().eq("id",id)
  }
})

test("mobile named business opens the Settings shortcut from contextual help and keeps one encrypted tenant copy",async({page,context,errors})=>{
  test.skip(!isLocal(),"Local disposable Supabase only")
  const env=localEnv(),id="offline-settings-"+randomUUID(),uid=env.E2E_OWNER_ID,phrase="Synthetic mobile phrase!"
  const admin=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}})
  try{
    expect((await admin.from("businesses").insert({id,owner_id:uid,name:"Synthetic mobile offline",data:{}})).error).toBeNull()
    await page.setViewportSize({width:360,height:780})
    await page.route("**/api/support",r=>r.fulfill({status:200,json:{available:true,conversation:null,messages:[],history:[]}}))
    // Check an authenticated real named workspace, not a mock snapshot response.
    await page.goto("/business/"+id)
    await expect(page.getByTestId("offline-snapshot-card")).toHaveCount(0)
    await expect(page.getByTestId("offline-snapshot-switch")).toHaveCount(0)
    await expect(page.locator('[data-journey="menu-button"][data-offline-settings-link]')).toBeVisible()
    await page.locator("[data-support-fab]").click()
    await page.locator('[role="dialog"] input').first().fill("Copia privada")
    const guide=page.locator('[data-guide-id="cuenta-07"]')
    await expect(guide).toBeVisible()
    await guide.click()
    const tour=page.locator("[data-tour-overlay]")
    await expect(tour).toBeVisible()
    await expect(tour).toContainText("Configuración")
    await tour.locator("button").first().click()
    await expect(tour).toHaveCount(0)
    await page.locator('[data-journey="menu-button"]').click()
    await page.getByTestId("sidebar-settings").click()
    await page.locator("#settings-tab-account").click()
    const card=page.getByTestId("offline-snapshot-settings"),toggle=page.getByTestId("offline-snapshot-switch")
    await expect(card).toBeVisible()
    const requests:string[]=[]
    page.on("request",r=>{if(r.url().includes("/api/account/offline-snapshot?"))requests.push(r.url())})
    await toggle.click()
    await card.getByLabel("Frase secreta (12 caracteres mínimo)").fill(phrase)
    await card.getByLabel("Repite la frase").fill(phrase)
    await card.getByRole("button",{name:"Guardar copia cifrada",exact:true}).click()
    await expect(toggle).toBeChecked()
    expect(requests.some(r=>new URL(r).searchParams.get("business")===id&&!new URL(r).searchParams.has("check"))).toBeTruthy()
    expect(requests.filter(r=>!new URL(r).searchParams.has("check")).every(r=>new URL(r).searchParams.get("business")===id)).toBeTruthy()
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(361)
    await page.goto("/dashboard")
    await page.waitForFunction(async(business)=>{
      const moduleUrl="/offline-snapshot-store.mjs"
      const mod=await import(moduleUrl)
      return !await mod.snapshotStatus(business)
    },id)
    await page.locator('[data-journey="menu-button"]').click()
    await page.getByTestId("sidebar-settings").click()
    await page.locator("#settings-tab-account").click()
    await expect(page.getByTestId("offline-snapshot-switch")).not.toBeChecked()
    expect(errors).toEqual([])
  }finally{await admin.from("businesses").delete().eq("id",id)}
})

test("owner operational snapshot obeys effective paid plan after downgrade and expiry, preserving retained data",async({browser})=>{
  test.skip(!isLocal(),"Local Supabase only")
  const env=localEnv(),id=randomUUID(),email="offline-plan-"+id+"@gastrometrics.test",password="Test-"+id+"-1"
  const admin=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}})
  const context=await browser.newContext({storageState:{cookies:[],origins:[]}})
  let uid:string|undefined
  try{
    const created=await admin.auth.admin.createUser({email,password,email_confirm:true})
    expect(created.error).toBeNull();uid=created.data.user!.id
    const plan=async(plan_slug:string,plan_expires_at:string|null=null)=>{
      expect((await admin.from("account_plans").update({plan_slug,plan_expires_at,cancel_at_period_end:false,current_period_end:null}).eq("account_id",uid!)).error).toBeNull()
    }
    await plan("chef-de-partie")
    expect((await admin.from("recipes").insert({id:id+"-recipe",business_id:null,owner_id:uid,name:"Retained recipe",classification:"Hot",data:{yieldAmount:2}})).error).toBeNull()
    expect((await admin.from("inventory_items").insert({id:id+"-inventory",business_id:null,owner_id:uid,data:{name:"Retained inventory",currentStock:25,unit:"kg",price:99}})).error).toBeNull()
    expect((await admin.from("menus").insert({id:id+"-menu",business_id:null,owner_id:uid,name:"Retained menu",data:{items:[{recipeId:id+"-recipe",enabled:true}]}})).error).toBeNull()
    const page=await context.newPage()
    await signIn(page,email,password)
    const snapshot=async(check=false)=>{
      const r=await page.request.get("/api/account/offline-snapshot?business=main"+(check?"&check=1":""))
      expect(r.ok()).toBeTruthy()
      expect(r.headers()["cache-control"]).toContain("no-store")
      return r.json()
    }
    const paid=await snapshot()
    expect(paid).toMatchObject({schema:2,capabilities:{recipes:true,inventory:true,menus:true},inventory:[{name:"Retained inventory"}],menus:[{name:"Retained menu"}]})
    expect((await snapshot(true)).epoch).toBe(paid.epoch)
    await plan("foodie")
    const foodie=await snapshot()
    expect(foodie).toMatchObject({capabilities:{recipes:true,inventory:false,menus:false},recipes:[{name:"Retained recipe"}],inventory:[],menus:[]})
    expect(foodie.epoch).not.toBe(paid.epoch)
    expect((await snapshot(true)).epoch).toBe(foodie.epoch)
    // A downgraded owner retains both businesses, but an excess workspace is not
    // operational offline even while the owner still has backup/export access.
    expect((await admin.from("businesses").insert([{id:id+"-active",owner_id:uid,name:"Active workspace",created_at:"2020-01-01T00:00:00Z",data:{}},{id:id+"-locked",owner_id:uid,name:"Locked workspace",created_at:"2020-01-02T00:00:00Z",data:{}}])).error).toBeNull()
    const blocked=await page.request.get("/api/account/offline-snapshot?business="+id+"-locked")
    expect(blocked.status()).toBe(403)
    expect(await blocked.json()).toEqual({error:"forbidden"})
    await plan("sous-chef",new Date(Date.now()-60000).toISOString())
    const expired=await snapshot()
    expect(expired).toMatchObject({capabilities:{recipes:true,inventory:false,menus:false},inventory:[],menus:[]})
    const end=Date.now()+3600000
    await plan("sous-chef",new Date(end).toISOString())
    const restored=await snapshot()
    expect(restored).toMatchObject({capabilities:{recipes:true,inventory:true,menus:true},inventory:[{name:"Retained inventory"}],menus:[{name:"Retained menu"}]})
    expect(restored.expiresAt).toBeLessThanOrEqual(end)
    expect((await page.request.get("/api/account/offline-snapshot?business="+id+"-locked&check=1")).ok()).toBeTruthy()
    // Nothing was deleted; the same original owner records remain after re-upgrade.
    expect((await admin.from("inventory_items").select("id").eq("id",id+"-inventory").single()).data?.id).toBe(id+"-inventory")
  }finally{
    await context.close()
    if(uid)await admin.auth.admin.deleteUser(uid)
  }
})
