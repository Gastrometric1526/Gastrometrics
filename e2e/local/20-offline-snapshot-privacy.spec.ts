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
    const card=page.getByTestId("offline-snapshot-card")
    await expect(card).toBeVisible()
    await card.getByRole("button",{name:"Guardar copia cifrada",exact:true}).click()
    await card.getByLabel("Frase secreta (12 caracteres mínimo)").fill(phrase)
    await card.getByLabel("Repite la frase").fill(phrase)
    await card.getByRole("button",{name:"Guardar copia cifrada",exact:true}).last().click()
    await expect(card).toContainText("La copia está lista hasta")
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
