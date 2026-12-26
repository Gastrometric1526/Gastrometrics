/** Local disposable account only: real browser + authenticated direct insert + concurrent quota. */
import { createClient } from "@supabase/supabase-js"
import { randomUUID } from "node:crypto"
import { test, expect, isLocal, localEnv, quietOverlays, signIn, collectErrors } from "./fixtures"
import { CURRENT_LEGAL_VERSION } from "../../lib/legal"
import es from "../../lib/i18n/locales/es"

test("Foodie creation is locked on Dashboard and Businesses; paid creation and downgrade preserve business", async({browser})=>{
  test.skip(!isLocal(),"Disposable local Supabase only")
  const env=localEnv(), auth={persistSession:false,autoRefreshToken:false}
  const backend=new URL(env.NEXT_PUBLIC_SUPABASE_URL)
  if(backend.protocol!=="http:"||!["127.0.0.1","localhost"].includes(backend.hostname)||backend.username||backend.password)throw Error("Local backend required")
  const admin=createClient(backend.origin,env.SUPABASE_SERVICE_ROLE_KEY,{auth})
  const client=createClient(backend.origin,env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{auth})
  const email=`gate-${randomUUID()}@gastrometrics.test`, password=`test-${randomUUID()}`
  const res=await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{full_name:"Synthetic Foodie",gm_onboarding:{status:"skipped",at:new Date().toISOString()}}})
  expect(res.error).toBeNull(); const id=res.data.user!.id
  const context=await browser.newContext({baseURL:"http://localhost:3100",storageState:{cookies:[],origins:[]},viewport:{width:1280,height:900},reducedMotion:"reduce"})
  const page=await context.newPage(), errors=collectErrors(page)
  const count=async()=>{const {count,error}=await admin.from("businesses").select("id",{count:"exact",head:true}).eq("owner_id",id);expect(error).toBeNull();return count}
  try{
    expect((await admin.from("profiles").update({preferred_language:"es",terms_version:CURRENT_LEGAL_VERSION,terms_accepted_at:new Date().toISOString()}).eq("id",id)).error).toBeNull()
    await quietOverlays(context,id)
    await context.addInitScript(id=>{localStorage.setItem("app_language","es");localStorage.setItem(`gm_founder_checked:${id}`,"1")},id)
    await signIn(page,email,password)
    await page.goto("/dashboard")
    const dash=page.locator('[data-tour="dash-add-business"]')
    await expect(dash).toContainText(es.addbiz_paid_cta); await dash.click()
    await expect(page.getByRole("dialog",{name:es.addbiz_paid_required_title})).toContainText(es.addbiz_paid_required_desc)
    await expect(page.locator('#name')).toHaveCount(0)
    await page.keyboard.press("Escape")
    await page.goto("/negocios")
    const add=page.locator('[data-tour="negocios-new"]')
    await expect(add).toContainText(es.addbiz_paid_cta); await add.click()
    await expect(page.getByRole("dialog",{name:es.addbiz_paid_required_title})).toBeVisible()
    await page.keyboard.press("Escape")
    expect(await count()).toBe(0)
    expect((await client.auth.signInWithPassword({email,password})).error).toBeNull()
    // Forged frontend plan/cache cannot grant write access on the actual database.
    expect((await client.from("businesses").insert({id:"blocked-"+id,owner_id:id,name:"Forbidden"})).error?.message).toContain("gm_business_creation_plan_required")
    expect((await client.from("ingredients").insert({id:"personal-"+id,owner_id:id,business_id:null,name:"Personal ingredient",category:"OTROS",data:{unit:"gramos",presentation:"Bolsa",pricing:{purchasePrice:100,netContent:1000,pricePerUnit:.1}}})).error).toBeNull()
    expect((await admin.from("account_plans").update({plan_slug:"home-cook"}).eq("account_id",id)).error).toBeNull()
    await page.reload();await expect(add).toContainText(es.negocios_new_button);await add.click()
    const form=page.getByRole("dialog",{name:es.addbiz_dialog_title})
    await form.locator("#name").fill("Paid branch")
    await form.getByRole("button",{name:"Siguiente"}).click()
    await form.getByRole("button",{name:"Siguiente"}).click()
    await form.getByRole("button",{name:"Crear negocio"}).click()
    await expect(page.getByRole("dialog",{name:/«Paid branch» está listo/})).toBeVisible()
    expect(await count()).toBe(1)
    expect((await client.from("businesses").insert({id:"overflow-"+id,owner_id:id,name:"Forbidden"})).error?.message).toContain("gm_business_creation_limit_reached")
    // Raise quota, then two simultaneous real PostgREST requests compete for exactly one remaining place.
    expect((await admin.from("account_plans").update({plan_slug:"sous-chef"}).eq("account_id",id)).error).toBeNull()
    const concurrent=await Promise.all(["a","b"].map(n=>client.from("businesses").insert({id:`race-${n}-${id}`,owner_id:id,name:`Concurrent ${n}`})))
    expect(concurrent.filter(x=>!x.error)).toHaveLength(1)
    expect(concurrent.find(x=>x.error)?.error?.message).toContain("gm_business_creation_limit_reached")
    expect(await count()).toBe(2)
    expect((await admin.from("account_plans").update({plan_slug:"foodie"}).eq("account_id",id)).error).toBeNull()
    await page.goto("/negocios"); await expect(add).toContainText(es.addbiz_paid_cta)
    await expect(page.getByText("Paid branch",{exact:true}).first()).toBeVisible()
    expect(await count()).toBe(2)
    expect((await client.from("businesses").insert({id:"after-downgrade-"+id,owner_id:id,name:"Forbidden"})).error?.message).toContain("gm_business_creation_plan_required")
    expect((await client.from("ingredients").select("id").eq("id","personal-"+id)).data).toEqual([{id:"personal-"+id}])
    expect(errors).toEqual([])
  }finally{
    await context.close()
    await client.auth.signOut()
    await admin.auth.admin.deleteUser(id)
  }
})
