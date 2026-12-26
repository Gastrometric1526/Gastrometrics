/** Explicitly opt-in, actual localhost Supabase + UI proof. Never point at an existing restaurant. */
import { test, expect, type BrowserContext, type Page } from "@playwright/test"
import { randomUUID, randomBytes } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import { localEnv, quietOverlays, signIn } from "./fixtures"
import { CURRENT_LEGAL_VERSION } from "../../lib/legal"

const base = "http://localhost:3117"
test("confirmed Settings wipe → owner support restore, with both test-only gates open", async ({browser})=>{
  test.skip(process.env.GM_RECOVERY_ENABLE_TEST!=="1","Separate opt-in test only")
  const env=localEnv()
  if(env.E2E_LOCAL!=="1" || env.E2E_EMAIL!=="e2e@gastrometrics.test" || process.env.E2E_BASE_URL ||
     process.env.VERIFIED_WORKSPACE_RECOVERY!=="true" || process.env.VERIFIED_ADMIN_WORKSPACE_RESTORE!=="true" ||
     !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(env.NEXT_PUBLIC_SUPABASE_URL||"") ||
     process.env.NEXT_PUBLIC_SUPABASE_URL!==env.NEXT_PUBLIC_SUPABASE_URL ||
     process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!==env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
     process.env.SUPABASE_SERVICE_ROLE_KEY!==env.SUPABASE_SERVICE_ROLE_KEY ||
     process.env.ADMIN_PASSCODE!=="synthetic-interaction-audit-only-2026" || process.env.RESEND_API_KEY || process.env.STRIPE_SECRET_KEY) throw Error("Disposable localhost environment required")
  const backend=new URL(env.NEXT_PUBLIC_SUPABASE_URL)
  const allowed=new Set([base,"http://127.0.0.1:3117",backend.origin])
  const service=createClient(backend.origin,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
  const run=randomUUID(),pass="fixture-"+randomBytes(18).toString("hex")
  const users:{id:string,email:string}[]=[],contexts:BrowserContext[]=[]
  let supportEmail:string|undefined
  async function createUser(kind:string,plan="foodie"){
    const email=`recovery-${kind}-${run}@gastrometrics.test`
    const {data,error}=await service.auth.admin.createUser({email,password:pass,email_confirm:true,user_metadata:{full_name:"Synthetic recovery fixture",gm_onboarding:{status:"skipped",at:new Date().toISOString()}}})
    if(error || !data.user) throw Error("Synthetic fixture creation failed")
    const user={id:data.user.id,email};users.push(user)
    const {error:profileError}=await service.from("profiles").update({full_name:"Synthetic recovery fixture",preferred_language:"es",terms_version:CURRENT_LEGAL_VERSION,terms_accepted_at:new Date().toISOString()}).eq("id",user.id)
    if(profileError) throw Error("Synthetic profile update failed")
    const {error:planError}=await service.from("account_plans").upsert({account_id:user.id,plan_slug:plan,updated_at:new Date().toISOString()})
    if(planError) throw Error("Synthetic plan setup failed")
    return user
  }
  async function session(user?:{id:string,email:string}){
    const context=await browser.newContext({baseURL:base,locale:"es-HN",serviceWorkers:"block",viewport:{width:1280,height:900}})
    contexts.push(context)
    await context.route("**/*",route=>{
      try{return allowed.has(new URL(route.request().url()).origin)?route.continue():route.abort("blockedbyclient")}
      catch{return route.abort("blockedbyclient")}
    })
    await context.routeWebSocket("**/*",ws=>{
      try{
        const url=new URL(ws.url())
        if(url.protocol==="ws:")url.protocol="http:"
        if(url.protocol==="wss:")url.protocol="https:"
        if(allowed.has(url.origin)){ws.connectToServer();return}
      }catch{}
      ws.close({code:1008,reason:"non-local test network blocked"})
    })
    if(user)await quietOverlays(context,user.id)
    const page=await context.newPage()
    if(user)await signIn(page,user.email,pass)
    return page
  }
  async function fixtureRow(rowId:string,ownerId:string){
    const {error}=await service.from("ingredients").insert({id:rowId,owner_id:ownerId,business_id:null,name:"Synthetic test ingredient",category:"OTROS",data:{fixture:run}})
    if(error)throw Error("Synthetic ingredient setup failed")
  }
  async function row(rowId:string){
    const {data,error}=await service.from("ingredients").select("id,owner_id,business_id,name,category,data").eq("id",rowId).maybeSingle()
    if(error)throw Error("Synthetic row read failed")
    return data
  }
  async function danger(page:Page,accountId:string){
    await page.goto("/admin?tab=cuentas&sub=lista&account="+encodeURIComponent(accountId))
    await page.getByRole("tab",{name:"Zona de peligro",exact:true}).click()
    const panel=page.getByTestId("admin-workspace-recovery")
    await expect(panel).toBeVisible()
    return panel
  }
  async function settings(page:Page){
    await page.goto("/dashboard")
    await page.getByRole("button",{name:"Configuración",exact:true}).first().click()
    await page.locator("#settings-tab-account").click()
  }
  try{
    const owner=await createUser("admin","chef-ejecutivo"),target=await createUser("target"),other=await createUser("other")
    supportEmail=owner.email
    const {error:memberError}=await service.from("admin_members").insert({email:owner.email,role:"owner",status:"active"})
    if(memberError)throw Error("Synthetic Admin owner setup failed")
    const targetRow="recovery-target-"+run,otherRow="recovery-other-"+run
    await fixtureRow(targetRow,target.id);await fixtureRow(otherRow,other.id)
    const original=await row(targetRow),untouched=await row(otherRow)
    expect(original?.owner_id).toBe(target.id);expect(untouched?.owner_id).toBe(other.id)

    const anonymous=await session()
    expect((await anonymous.request.get("/api/account/wipe-content",{maxRedirects:0})).status()).toBe(401)
    expect((await anonymous.request.get("/api/admin/workspace-recovery?userId="+target.id,{maxRedirects:0})).status()).toBe(401)
    const admin=await session(owner),customer=await session(target),outsider=await session(other)
    await admin.goto("/admin")
    expect((await admin.request.post("/api/admin/account-login",{maxRedirects:0})).status()).toBe(200)
    let panel=await danger(admin,target.id)
    await expect(panel.getByTestId("admin-workspace-recovery-state")).toContainText("No hay un punto de recuperación verificado")
    await expect(panel.getByRole("button",{name:"Restaurar datos",exact:true})).toHaveCount(0)
    const initial=await (await admin.request.get("/api/admin/workspace-recovery?userId="+target.id,{maxRedirects:0})).json()
    expect(initial).toMatchObject({state:"none",point:null,restoreEnabled:false})

    // Unauthorized target claims cannot operate another account.
    expect((await outsider.request.post("/api/account/wipe-content",{maxRedirects:0,data:{action:"wipe",accountId:target.id,confirmEmail:target.email}})).status()).toBe(400)
    expect((await outsider.request.get("/api/admin/workspace-recovery?userId="+target.id,{maxRedirects:0})).status()).toBe(401)
    expect(await row(targetRow)).toEqual(original);expect(await row(otherRow)).toEqual(untouched)
    const beforeWipe=await (await customer.request.get("/api/account/wipe-content",{maxRedirects:0})).json()
    expect(beforeWipe).toMatchObject({enabled:true,canWipe:true,pending:false})
    await settings(customer)
    await customer.getByRole("button",{name:"Borrar todo el contenido",exact:true}).click()
    await customer.locator("#workspace-recovery-email").fill(target.email)
    const wipeResponse=customer.waitForResponse(r=>r.request().method()==="POST"&&new URL(r.url()).pathname==="/api/account/wipe-content")
    const reloaded=customer.waitForEvent("framenavigated",{predicate:frame=>frame===customer.mainFrame()})
    await customer.getByRole("button",{name:"Sí, borrar todo",exact:true}).click()
    const wipe=await wipeResponse
    expect(wipe.status()).toBe(200)
    // Settings reloads immediately on success, so Chromium may discard the response body.
    // The route unit test checks {ok:true}; here require the actual reload and persisted DB/UI state.
    await reloaded
    await customer.waitForLoadState("domcontentloaded")
    await expect.poll(()=>row(targetRow)).toBeNull()
    expect(await row(otherRow)).toEqual(untouched)

    await settings(customer)
    await expect(customer.getByRole("link",{name:"Contactar soporte para recuperar contenido",exact:true})).toBeVisible()
    await expect(customer.getByRole("button",{name:"Restaurar contenido",exact:true})).toHaveCount(0)
    await expect(customer.getByRole("button",{name:"Borrar todo el contenido",exact:true})).toHaveCount(0)
    expect((await customer.request.post("/api/account/wipe-content",{maxRedirects:0,data:{action:"restore",confirmEmail:target.email}})).status()).toBe(400)

    panel=await danger(admin,target.id)
    await expect(panel.getByTestId("admin-workspace-recovery-state")).toHaveText("Punto disponible")
    await expect(panel.getByTestId("admin-workspace-recovery-countdown")).toBeVisible()
    const available=await (await admin.request.get("/api/admin/workspace-recovery?userId="+target.id,{maxRedirects:0})).json()
    expect(available).toMatchObject({accountId:target.id,state:"available",restoreEnabled:true,point:{restoredAt:null}})
    expect(typeof available.point.settingsWipeConfirmedAt).toBe("string")
    expect(Date.parse(available.point.expiresAt)-Date.parse(available.point.createdAt)).toBe(14*86400000)
    expect(available.point).not.toHaveProperty("payload")
    const pointId=available.point.id
    expect((await admin.request.post("/api/admin/workspace-recovery",{maxRedirects:0,data:{action:"restore",userId:other.id,recoveryId:pointId,confirmEmail:other.email}})).status()).toBe(409)
    expect(await row(targetRow)).toBeNull();expect(await row(otherRow)).toEqual(untouched)

    await panel.getByRole("button",{name:"Restaurar datos",exact:true}).click()
    const confirm=panel.getByRole("button",{name:"Restaurar datos",exact:true})
    await panel.locator("#admin-recovery-confirm-email").fill(other.email)
    await expect(confirm).toBeDisabled()
    await panel.locator("#admin-recovery-confirm-email").fill(target.email)
    await expect(confirm).toBeEnabled()
    const restoreResponse=admin.waitForResponse(r=>r.request().method()==="POST"&&new URL(r.url()).pathname==="/api/admin/workspace-recovery")
    await confirm.click()
    const restored=await restoreResponse
    expect(restored.status()).toBe(200);expect(await restored.json()).toEqual({ok:true})
    await expect(panel.getByTestId("admin-workspace-recovery-state")).toHaveText("Punto restaurado")
    await expect(panel.getByRole("button",{name:"Restaurar datos",exact:true})).toHaveCount(0)
    expect(await row(targetRow)).toEqual(original);expect(await row(otherRow)).toEqual(untouched)
    const final=await (await admin.request.get("/api/admin/workspace-recovery?userId="+target.id,{maxRedirects:0})).json()
    expect(final).toMatchObject({state:"restored",restoreEnabled:false,point:{id:pointId,restoredByAdmin:owner.email}})
    expect((await admin.request.post("/api/admin/workspace-recovery",{maxRedirects:0,data:{action:"restore",userId:target.id,recoveryId:pointId,confirmEmail:target.email}})).status()).toBe(409)
    expect(await row(targetRow)).toEqual(original);expect(await row(otherRow)).toEqual(untouched)
    const finalSettings=await (await customer.request.get("/api/account/wipe-content",{maxRedirects:0})).json()
    expect(finalSettings).toMatchObject({enabled:true,canWipe:true,pending:false,expiresAt:null})
  }finally{
    for(const context of contexts)await context.close()
    let cleanupFailed=false
    if(supportEmail){const {error}=await service.from("admin_members").delete().eq("email",supportEmail);cleanupFailed ||= Boolean(error)}
    for(const user of users){const {error}=await service.auth.admin.deleteUser(user.id);cleanupFailed ||= Boolean(error)}
    if(cleanupFailed)throw Error("Synthetic fixture cleanup failed")
  }
})
