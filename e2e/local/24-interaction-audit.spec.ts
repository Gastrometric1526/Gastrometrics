/**
 * Systematic browser control census on the disposable local application.
 * "hit target" is not equivalent to a verified business action. Every row
 * explicitly distinguishes real reversible interactions from actionability
 * checks, disabled/off-canvas controls and unresolved findings.
 */
import type { BrowserContext, Locator, Page, TestInfo } from "@playwright/test"
import { createClient } from "@supabase/supabase-js"
import { test, expect, isLocal, localEnv, collectErrors } from "./fixtures"
import { observeHydration } from "./hydration-diagnostics"
import { MODULES } from "./modules"
import { expectNoHorizontalOverflow } from "../helpers"
import { ADMIN_SPACES, spaceParts } from "../../lib/admin/nav"
import { getPlanBySlug, type FeatureKey } from "../../lib/plans"
import fs from "node:fs"

const sel = 'button,a[href],input,select,textarea,summary,[role="button"],[role="link"],[role="tab"],[role="checkbox"],[role="radio"],[role="switch"],[role="combobox"],[role="slider"],[role="menuitem"],[role="option"],[contenteditable="true"],[tabindex]:not([tabindex="-1"]),[onclick]'
const sizes = [{width:1280,height:900},{width:360,height:780}]
type Row = {id:string; tag:string; role:string; type:string; label:string; href:string; disabled:boolean; readonly:boolean; inputMode:string; maxLength:number|null; outside:boolean; popup:string; expanded:string|null; selected:string|null; status:string; note?:string}
const loc = (p:Page,id:string)=>p.locator('[data-qa-audit-id="'+id+'"]')
const local = (url:string)=>{try {const u=new URL(url);return u.protocol==="http:"&&["localhost","127.0.0.1"].includes(u.hostname)&&!u.username&&!u.password}catch{return false}}
async function fence(context:BrowserContext){
 if(!isLocal()||process.env.GM_INTERACTION_AUDIT!=="1"||process.env.E2E_BASE_URL||process.env.NEXT_PUBLIC_SUPABASE_URL!==localEnv().NEXT_PUBLIC_SUPABASE_URL||!local(localEnv().NEXT_PUBLIC_SUPABASE_URL))throw Error("Audit requires isolated local synthetic data")
 const origins=new Set(["http://localhost:3100","http://127.0.0.1:3100",new URL(localEnv().NEXT_PUBLIC_SUPABASE_URL).origin])
 await context.route("**/*",route=>{try{return origins.has(new URL(route.request().url()).origin)?route.continue():route.abort("blockedbyclient")}catch{return route.abort("blockedbyclient")}})
}
async function census(page:Page,phase:string,within?:Locator):Promise<Row[]>{
 const controls=(within??page.locator("body")).locator("*")
 return controls.evaluateAll((elements,{phase,sel})=>{
  const result=[]
  for(const [i,e] of elements.entries()){
   if(!(e instanceof HTMLElement))continue
   const c=getComputedStyle(e),r=e.getBoundingClientRect()
   // Include root custom pointer controls and React click handlers, rather than
   // every icon/text descendant inheriting its parent's cursor.
   const custom=!e.matches(sel)&&(typeof e.onclick==="function"||(c.cursor==="pointer"&&(!e.parentElement||getComputedStyle(e.parentElement).cursor!=="pointer")))
   if(!e.matches(sel)&&(!custom||e.closest(sel)))continue
   if(!r.width||!r.height||c.visibility==="hidden"||c.display==="none"||e.closest('[inert],[aria-hidden="true"]'))continue
   // Chromium retains descendant layout boxes for explicitly closed details.
   // Their contents are not user-visible until the summary is opened below.
   let hiddenByDetails=false
   for(let p=e.parentElement;p;p=p.parentElement){
    if(p instanceof HTMLDetailsElement&&!p.open&&!(p.querySelector(":scope > summary")?.contains(e))){hiddenByDetails=true;break}
   }
   if(hiddenByDetails)continue
   if(typeof e.checkVisibility==="function"&&!e.checkVisibility({checkVisibilityCSS:true,contentVisibilityAuto:true}))continue
   const label=(e.getAttribute("aria-label")||e.getAttribute("title")||e.getAttribute("placeholder")||Array.from((e as HTMLInputElement).labels??[]).map(l=>l.textContent??"").join(" ")||e.textContent||"").replace(/\s+/g," ").trim().slice(0,120)
   const id=e.getAttribute("data-qa-audit-id")??phase+"-"+i
   e.setAttribute("data-qa-audit-id",id)
   const disabled=e.matches(":disabled")||e.getAttribute("aria-disabled")==="true"
   const outside=r.right<=0||r.left>=window.innerWidth
   result.push({id,tag:e.tagName.toLowerCase(),role:e.getAttribute("role")??"",type:e.getAttribute("type")??"",label,href:e.getAttribute("href")??"",disabled,readonly:e.hasAttribute("readonly"),inputMode:e.getAttribute("inputmode")??"",maxLength:e.hasAttribute("maxlength")?Number(e.getAttribute("maxlength")):null,outside,popup:e.getAttribute("aria-haspopup")??"",expanded:e.getAttribute("aria-expanded"),selected:e.getAttribute("aria-selected"),status:"discovered",...(custom?{note:"custom pointer/click target; infer no business effect from cursor"}:{})})
  }
  return result
 },{phase,sel})
}
const errText=(e:unknown)=>String(e).split("\n").slice(0,16).join(" ").slice(0,1000)
async function hitTargets(page:Page,rows:Row[]){
 for(const row of rows){
  if(row.disabled){row.status="disabled";continue}
  if(row.outside){row.status="off-canvas";continue}
  if(row.type==="hidden"){row.status="hidden";continue}
  const target=loc(page,row.id)
  try {
   // A real Playwright actionability check, twice. Does not trigger a write,
   // send mail, delete accounts, charge money or make external calls.
   // Some controlled widgets remount their actual button when asynchronously
   // loaded data or popover position settles. Recover only a unique identical
   // explicitly labelled target, never a generic first button.
   for(let i=0;i<2;i++){
    try {await target.click({trial:true,timeout:1800})}
    catch(e){
     if(await target.count()||!row.label)throw e
     const replacement=page.locator(row.tag+'[aria-label='+JSON.stringify(row.label)+']').filter({visible:true})
     if(await replacement.count()!==1)throw e
     await replacement.evaluate((el,id)=>el.setAttribute("data-qa-audit-id",id),row.id)
     await target.click({trial:true,timeout:2500})
    }
   }
   row.status="hit-target-twice"
  }catch(e){row.status="unresolved";row.note=errText(e)}
 }
}
async function reversible(page:Page,rows:Row[],all:Row[],phase:string){
 // Real tab selection exposes every available report/list/production panel.
 const tabs=rows.filter(r=>r.role==="tab"&&r.status==="hit-target-twice")
 for(const [i,row] of tabs.entries()){
  try{
   const target=loc(page,row.id)
   await target.click({timeout:3000});await expect(target).toHaveAttribute("aria-selected","true")
   await target.click({timeout:3000});await expect(target).toHaveAttribute("aria-selected","true")
   row.status="tab-selected-twice"
   const panel=page.locator('[role="tabpanel"]:visible').last()
   if(await panel.count()){
    const items=await census(page,phase+"-tab-"+i,panel);await hitTargets(page,items);all.push(...items)
   }
  }catch(e){row.status="unresolved";row.note=errText(e)}
 }
 // Real disclosure controls, select menus and standard popovers. Never click
 // arbitrary menu items whose business effect has not been explicitly asserted.
 for(const row of rows.filter(r=>(r.tag==="summary"||["listbox","menu","dialog"].includes(r.popup))&&r.status==="hit-target-twice")){
  if(/eliminar|borrar|pagar|cobrar|refund|delete|reembolso|cancelar plan/i.test(row.label))continue
  try{
   const target=loc(page,row.id)
   if(!(await target.isVisible())){row.note="state changed by tab; revisit its own panel";continue}
   for(let i=0;i<2;i++){
    if(row.tag==="summary"){
     const details=target.locator(".."),before=await details.getAttribute("open")
     await target.click({timeout:3000})
     expect((await details.getAttribute("open"))!==null).toBe(before===null)
     if(i===0&&before===null){
      // Provider choices load on disclosure toggle. Wait for the opened panel
      // to finish its local request before enumerating its enabled controls.
      await page.waitForLoadState("networkidle")
      const child=await census(page,phase+"-detail-"+row.id,details);await hitTargets(page,child);all.push(...child)
     }
     await target.click({timeout:3000});expect((await details.getAttribute("open"))!==null).toBe(before!==null)
    }else{
     await target.click({timeout:3000})
     // Radix AlertDialog correctly uses aria-haspopup=dialog on the trigger
     // and role=alertdialog on the opened modal (e.g. logout confirmation).
     const controlled=await target.getAttribute("aria-controls")
     const candidates=page.locator(row.popup==="dialog"?'[role="dialog"]:visible,[role="alertdialog"]:visible':'[role="'+row.popup+'"]:visible')
     const opened=controlled?page.locator('[id='+JSON.stringify(controlled)+']'):candidates.last()
     await expect(opened).toBeVisible({timeout:3000})
     const popupKey=phase+"-"+row.id+"-"+i
     await opened.evaluate((e,key)=>e.setAttribute("data-qa-audit-popup",key),popupKey)
     const popup=page.locator('[data-qa-audit-popup='+JSON.stringify(popupKey)+']')
     if(i===0){const children=await census(page,phase+"-popup-"+row.id,popup);await hitTargets(page,children);all.push(...children)}
     await page.keyboard.press("Escape")
     await expect(popup).toBeHidden({timeout:3000})
    }
   }
   row.status="disclosure-open-close-twice"
  }catch(e){row.status="unresolved";row.note=errText(e);await page.keyboard.press("Escape")}
 }
 // Actual safe search fields; original values restored. Other types are
 // exercised by named domain scenarios to check persistence, conversions,
 // constraints, invalid values and audit history rather than arbitrary input.
 for(const row of rows.filter(r=>r.status==="hit-target-twice"&&!r.readonly&&(r.type==="search"||/buscar|filtrar|search|filter/i.test(r.label))&&["input","textarea"].includes(r.tag)&&["text","search",""].includes(r.type))){
  try{
   const target=loc(page,row.id)
   if(!(await target.isVisible()))continue
   const before=await target.inputValue()
   for(let i=0;i<2;i++){const value="qa-sintetico-"+i;await target.fill(value);await expect(target).toHaveValue(value);await target.fill(before);await expect(target).toHaveValue(before)}
   row.status="search-edited-and-restored-twice"
  }catch(e){row.status="unresolved";row.note=errText(e)}
 }
}
const formOpeners:Record<string,string[]>={
 "/ingredientes":['[data-tour="ing-new"]','[data-tour="ing-import"]'],
 "/negocios":['[data-tour="negocios-new"]'],
 "/menus":['[data-tour="menus-new"]'],
 "/equipo":['[data-tour="equipo-invite"]'],
 "/ordenes-compra":['[data-testid="receipt-review-open"]'],
}
async function testDraftForms(page:Page,route:string,all:Row[]){
 for(const [n,selector] of (formOpeners[route]??[]).entries()){
  const trigger=page.locator(selector).filter({visible:true}).first()
  if(!(await trigger.count())||!(await trigger.isEnabled()))continue
  for(let repetition=0;repetition<2;repetition++){
   await trigger.click()
   const dialog=page.locator('[role="dialog"]:visible').last()
   await expect(dialog).toBeVisible()
   const rows=await census(page,"draft-"+n+"-"+repetition,dialog);await hitTargets(page,rows)
   for(const r of rows.filter(r=>r.status==="hit-target-twice"&&!r.readonly&&["input","textarea"].includes(r.tag)&&["text","email","number","tel","url",""].includes(r.type))){
    const input=loc(page,r.id)
    try{
     const before=await input.inputValue()
     // Use inputs' actual constraints: NumericInput uses type=text with
     // inputmode=decimal; currency is an uppercase three-letter ISO code.
     const sample=r.type==="number"||r.inputMode==="decimal"?"2":r.inputMode==="numeric"&&/fecha|date|dd\/mm/i.test(r.label)?"24/12/2026":r.inputMode==="numeric"?"2":r.type==="email"?"qa@gastrometrics.test":r.type==="url"?"https://example.test":r.type==="tel"?"12345678":r.maxLength===3?"DKK":"QA borrador"
     const value=r.maxLength===null?sample:sample.slice(0,r.maxLength)
     await input.fill(value);await expect(input).toHaveValue(value)
     await input.fill(before);await expect(input).toHaveValue(before)
     r.status="draft-edited-and-restored"
    }catch(e){r.status="unresolved";r.note=errText(e)}
   }
   for(const r of rows.filter(r=>r.status==="hit-target-twice"&&r.tag==="select")){
    const input=loc(page,r.id)
    try{
     if(await input.getAttribute("multiple")!==null)continue
     const before=await input.inputValue(),alternative=await input.locator("option").evaluateAll(options=>options.map(o=>({value:(o as HTMLOptionElement).value,disabled:(o as HTMLOptionElement).disabled}))).then(options=>options.find(o=>!o.disabled&&o.value!==before))
     if(!alternative)continue
     await input.selectOption(alternative.value);await expect(input).toHaveValue(alternative.value)
     await input.selectOption(before);await expect(input).toHaveValue(before)
     r.status="draft-select-changed-and-restored"
    }catch(e){r.status="unresolved";r.note=errText(e)}
   }
   for(const r of rows.filter(r=>r.status==="hit-target-twice"&&r.type==="checkbox")){
    const input=loc(page,r.id)
    try{const before=await input.isChecked();await input.setChecked(!before);expect(await input.isChecked()).toBe(!before);await input.setChecked(before);expect(await input.isChecked()).toBe(before);r.status="draft-check-changed-and-restored"}catch(e){r.status="unresolved";r.note=errText(e)}
   }
   all.push(...rows)
   await reversible(page,rows,all,"draft-reversible-"+n+"-"+repetition)
   await page.keyboard.press("Escape");await expect(dialog).toHaveCount(0)
  }
 }
}
async function report(info:TestInfo,rows:Row[],errors:string[]){
 const ledger=JSON.stringify({route:info.title,controls:rows,errors},null,2)
 const ledgerDir="test-results/control-ledgers"
 fs.mkdirSync(ledgerDir,{recursive:true})
 fs.writeFileSync(ledgerDir+"/"+info.testId+"-retry"+info.retry+".json",ledger)
 await info.attach("control-ledger",{body:ledger,contentType:"application/json"})
 const unresolved=rows.filter(r=>r.status==="unresolved")
 // Preserve findings before failing; do not describe an unverified control as passed.
 expect(unresolved.map(r=>({label:r.label,tag:r.tag,role:r.role,note:r.note}))).toEqual([])
 expect(errors).toEqual([])
}
test.skip(process.env.GM_INTERACTION_AUDIT!=="1"||!isLocal(),"Dedicated isolated interaction audit")
for(const viewport of sizes){
 test.describe("control census "+viewport.width+"px",()=>{
  test.use({viewport})
  for(const mod of MODULES){
   test(mod.path+" controls and reversible states",async({page,context,errors},info)=>{
    test.setTimeout(180000)
    await fence(context)
    await page.goto(mod.path,{waitUntil:"networkidle"})
    await expect(page.locator("main").first()).toContainText(mod.text)
    await expectNoHorizontalOverflow(page)
    const rows=await census(page,"initial"),all=[...rows]
    expect(rows.length).toBeGreaterThan(0)
    await hitTargets(page,rows)
    await reversible(page,rows,all,"initial")
    await page.goto(mod.path,{waitUntil:"networkidle"});await testDraftForms(page,mod.path,all)
    await report(info,all,errors)
   })
  }
 })
}
// Exact product catalog presentations and other lower plan gates remain tested in
// 20-barcode-catalog; this extra pass asserts the displayed server-backed plan.
const plans=[["foodie","Foodie"],["home-cook","Home Cook"],["chef-de-partie","Chef de Partie"],["sous-chef","Sous Chef"],["chef-ejecutivo","Chef Ejecutivo"]] as const
for(const [slug,name] of plans){
 test("plan "+slug+" retains core routes and displays actual entitlement",async({page,context,errors},info)=>{
  test.setTimeout(300000)
  await fence(context)
  const env=localEnv(),db=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}})
  try{
   expect((await db.from("account_plans").update({plan_slug:slug,plan_expires_at:null,cancel_at_period_end:false,current_period_end:null}).eq("account_id",env.E2E_OWNER_ID)).error).toBeNull()
   const before=await db.from("account_plans").select("plan_slug").eq("account_id",env.E2E_OWNER_ID).single()
   expect(before.data?.plan_slug).toBe(slug)
   await page.goto("/mi-plan",{waitUntil:"networkidle"})
   const current=page.getByRole("button",{name:"Plan actual",exact:true})
   await expect(current).toHaveCount(1)
   await expect(page.locator("#plan-"+slug).getByRole("button",{name:"Plan actual",exact:true})).toBeDisabled()
   await expect(page.locator("#plan-"+slug)).toContainText(name)
   const enabled=new Set(getPlanBySlug(slug).unlockedFeatures)
   // Actual page gates, not just the presence of a marketing plan name.
   const gates:Record<string,{feature:FeatureKey;alternatives?:FeatureKey[]}>={
    "/inventario":{feature:"inventory"},
    "/ordenes-compra":{feature:"purchase_orders_manual",alternatives:["purchase_orders_auto"]},
    "/salon":{feature:"pos",alternatives:["bookings"]},
    "/ventas":{feature:"invoices",alternatives:["manual_sales","stats_finance"]},
    "/estadisticas":{feature:"stats_panorama"},
   }
   const all:Row[]=[]
   for(const viewport of sizes)for(const route of ["/ingredientes","/mis-recetas","/ficha-tecnica","/inventario","/ordenes-compra","/salon","/ventas","/estadisticas"]){
    await page.setViewportSize(viewport);await page.goto(route,{waitUntil:"networkidle"})
    const gate=gates[route],locked=gate&&!enabled.has(gate.feature)&&!gate.alternatives?.some(f=>enabled.has(f))
    if(locked)await expect(page.locator('[data-feature-locked="'+gate.feature+'"]')).toBeVisible()
    else {await expect(page.locator("main").first()).toBeVisible();await expect(page.locator("[data-feature-locked]")).toHaveCount(0)}
    await expectNoHorizontalOverflow(page)
    const rows=await census(page,slug+route.replaceAll("/","-"));await hitTargets(page,rows);all.push(...rows)
   }
   await report(info,all,errors)
  }finally{expect((await db.from("account_plans").update({plan_slug:"chef-ejecutivo",plan_expires_at:null}).eq("account_id",env.E2E_OWNER_ID)).error).toBeNull()}
 })
}

// Independent authenticated administrative session against disposable accounts.
// Read-only navigation and actionability; money, permissions, mail and recovery
// actions have their own guarded domain tests and are NEVER triggered blindly.
for(const viewport of sizes){
 test("admin all sections "+viewport.width+"px",async({page,context,errors},info)=>{
  test.setTimeout(900000)
  await page.setViewportSize(viewport);await fence(context)
  await context.addInitScript(()=>localStorage.setItem("tour_completed_admin-panel","true"))
  expect(process.env.ADMIN_PASSCODE,"only a synthetic CI admin code").toBeTruthy()
  await page.goto("/admin",{waitUntil:"networkidle"})
  const response=await page.request.post("/api/admin/verify",{data:{passcode:process.env.ADMIN_PASSCODE}})
  expect(response.status()).toBe(200)
  const all:Row[]=[]
  for(const space of ADMIN_SPACES)for(const part of spaceParts(space)){
   await page.goto("/admin?tab="+part.tab+"&sub="+part.sub,{waitUntil:"networkidle"})
   if(space.id==="hoy")await expect(page.locator('[data-tour="admin-title"]')).toBeVisible()
   else {
    const view=page.locator('[data-admin-space-view="'+space.id+'"]')
    await expect(view.locator('[data-admin-block="'+part.sub+'"]')).toBeVisible()
    const active=view.locator('[data-admin-part="'+part.sub+'"]')
    if(spaceParts(space).length>1)await expect(active).toHaveAttribute("aria-current","page")
   }
   await expectNoHorizontalOverflow(page)
   const rows=await census(page,"admin-"+part.tab+"-"+part.sub);await hitTargets(page,rows);all.push(...rows)
  }
  await report(info,all,errors)
 })
}
// Every real static public route emitted by Next's build is included, not just
// the manually curated public page smoke list. Use a fresh anonymous browser.
const staticRoutes=Object.keys(fs.existsSync(".next/prerender-manifest.json")?JSON.parse(fs.readFileSync(".next/prerender-manifest.json","utf8")).routes??{}:{}).filter(p=>p==="/"||["/about","/planes","/contacto","/calculadora-food-cost","/comparativa","/herramientas","/recursos","/login","/signup","/forgot-password","/reset-password","/recuperar-cuenta","/aviso-de-responsabilidad","/politica-privacidad","/terminos-de-uso","/resenas"].includes(p)||/^\/(software|caracteristicas|para|recursos|herramientas)\//.test(p))
for(const viewport of sizes){
 test("public static routes "+viewport.width+"px",async({browser},info)=>{
  test.setTimeout(900000)
  const context=await browser.newContext({baseURL:"http://localhost:3100",viewport,storageState:{cookies:[],origins:[]},serviceWorkers:"block"});await fence(context)
  // This fresh anonymous context bypasses the authenticated fixture, so
  // explicitly retain the same structural diagnostic and route/stack collector.
  await observeHydration(context)
  const page=await context.newPage(),errors=collectErrors(page)
  const all:Row[]=[]
  try{
   expect(staticRoutes.length).toBeGreaterThan(30)
   for(const route of staticRoutes){
    const res=await page.goto(route,{waitUntil:"networkidle"});expect(res?.status()).toBeLessThan(400)
    const consent=page.getByTestId("ads-consent-reject")
    if(await consent.isVisible()){await consent.click();await expect(page.getByTestId("ads-consent")).toBeHidden()}
    await expect(page.locator("body")).not.toBeEmpty()
    await expectNoHorizontalOverflow(page)
    const rows=await census(page,"public-"+route.replaceAll("/","-"));await hitTargets(page,rows);all.push(...rows)
   }
   await report(info,all,errors)
  }finally{await context.close()}
 })
}
