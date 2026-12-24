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
