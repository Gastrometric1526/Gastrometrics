/** Real route + account-detail UI on disposable local Supabase. Never enable restore flags,
 * contact a non-loopback backend or use an existing restaurant/customer account. */
import { test, expect, isLocal, localEnv } from "./fixtures"
import { createClient } from "@supabase/supabase-js"
import { expectNoHorizontalOverflow } from "../helpers"

test("Admin danger zone reads a genuine same-account point and refuses paused restoration", async ({ page, context }) => {
  const env = localEnv()
  if (!isLocal() || process.env.E2E_BASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL !== env.NEXT_PUBLIC_SUPABASE_URL ||
      process.env.VERIFIED_WORKSPACE_RECOVERY === "true" || process.env.VERIFIED_ADMIN_WORKSPACE_RESTORE === "true")
    throw Error("Requires disposable local backend and both recovery flags off")
  const backend = new URL(env.NEXT_PUBLIC_SUPABASE_URL)
  if (backend.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(backend.hostname) || backend.username || backend.password)
    throw Error("Only disposable local Supabase")
  if (env.E2E_EMAIL !== "e2e@gastrometrics.test") throw Error("Unexpected synthetic owner")
  const allowed = new Set(["http://localhost:3100", "http://127.0.0.1:3100", backend.origin])
  await context.route("**/*", route => allowed.has(new URL(route.request().url()).origin) ? route.continue() : route.abort("blockedbyclient"))
  const admin = createClient(backend.origin, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession:false, autoRefreshToken:false } })
  const {data:originalMember,error:readError}=await admin.from("admin_members").select("*").eq("email",env.E2E_EMAIL).maybeSingle()
  if(readError) throw readError
  const email="workspace-recovery-fixture@gastrometrics.test"
  const {data:created,error:createError}=await admin.auth.admin.createUser({email,password:"synthetic-passphrase-2026",email_confirm:true})
  if(createError || !created.user) throw createError || Error("Synthetic account not created")
  const id=created.user.id
  try {
    const {error:memberError}=await admin.from("admin_members").upsert({email:env.E2E_EMAIL,role:"owner",status:"active"})
    if(memberError) throw memberError
    const {error:ingredientError}=await admin.from("ingredients").insert({id:"synthetic-recovery-ingredient",owner_id:id,business_id:null,name:"Synthetic test ingredient",category:"test"})
    if(ingredientError) throw ingredientError
    // Seed a genuine recovery point via the exact migration RPC on a brand new disposable account only.
    const {data:pointId,error:wipeError}=await admin.rpc("workspace_wipe_from_settings_verified",{p_account:id,p_confirm_email:email})
    if(wipeError || typeof pointId!=="string") throw wipeError || Error("Missing synthetic point")
    await context.addInitScript(()=>localStorage.setItem("tour_completed_admin-panel","true"))
    await page.goto("/admin")
    expect((await page.request.post("/api/admin/account-login")).status()).toBe(200)
    const raw=await page.request.get("/api/admin/workspace-recovery?userId="+id)
    expect(raw.status()).toBe(200)
    const state=await raw.json()
    expect(state).toMatchObject({accountId:id,state:"available",point:{id:pointId},restoreEnabled:false})
    expect(Date.parse(state.point.expiresAt)-Date.parse(state.point.createdAt)).toBe(14*86400000)
    expect(state.point).not.toHaveProperty("payload")
    // Enter the exact account through the same deep link used by the Admin recovery inbox.
    await page.goto("/admin?tab=cuentas&sub=lista&account="+id)
    await page.getByRole("tab",{name:"Zona de peligro"}).click()
    const panel=page.getByTestId("admin-workspace-recovery")
    await expect(panel).toBeVisible()
    await expect(panel.getByTestId("admin-workspace-recovery-state")).toHaveText("Punto disponible")
    await expect(panel.getByTestId("admin-workspace-recovery-countdown")).toBeVisible()
    await expect(panel.getByRole("button",{name:"Restaurar datos"})).toHaveCount(0)
    for(const viewport of [{width:1280,height:900},{width:360,height:780}]){
      await page.setViewportSize(viewport)
      await expectNoHorizontalOverflow(page)
      await expect(panel.getByRole("button",{name:"Restaurar datos"})).toHaveCount(0)
    }
    const blocked=await page.request.post("/api/admin/workspace-recovery",{data:{action:"restore",userId:id,recoveryId:pointId,confirmEmail:email,force:true}})
    expect(blocked.status()).toBe(503)
    const after=await (await page.request.get("/api/admin/workspace-recovery?userId="+id)).json()
    expect(after).toMatchObject({state:"available",point:{id:pointId,restoredAt:null},restoreEnabled:false})
    await panel.getByRole("button",{name:"Respaldos históricos"}).click()
    await expect(page.getByRole("tab",{name:"Respaldos históricos"})).toHaveAttribute("aria-selected","true")
  } finally {
    await admin.auth.admin.deleteUser(id)
    if(originalMember) await admin.from("admin_members").upsert(originalMember)
    else await admin.from("admin_members").delete().eq("email",env.E2E_EMAIL)
  }
})
