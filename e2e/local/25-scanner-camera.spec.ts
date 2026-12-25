/** Real Chromium camera API with a synthetic video source; no physical-camera certification. */
import { chromium } from "@playwright/test"
import { createClient } from "@supabase/supabase-js"
import { randomUUID } from "node:crypto"
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { test, expect, AUTH_FILE, isLocal, localEnv, quietOverlays } from "./fixtures"
import es from "../../lib/i18n/locales/es"

test("camera and photo decode the same scoped product twice; media tracks stop and no data changes",async({},info)=>{
 test.skip(!isLocal(),"Disposable local Supabase only")
 test.setTimeout(180000)
 const env=localEnv(),backend=new URL(env.NEXT_PUBLIC_SUPABASE_URL)
 expect(backend.protocol).toBe("http:")
 expect(["127.0.0.1","localhost"]).toContain(backend.hostname)
 expect(process.env.E2E_BASE_URL).toBeFalsy()
 const image=path.resolve("lib/barcode/__fixtures__/fixtures/5701234567899-clean.png")
 const video=info.outputPath("synthetic-camera.y4m")
 fs.mkdirSync(path.dirname(video),{recursive:true})
 execFileSync("ffmpeg",["-hide_banner","-loglevel","error","-y","-loop","1","-i",image,"-vf","scale=576:-1,pad=640:480:(ow-iw)/2:(oh-ih)/2:white","-pix_fmt","yuv420p","-r","15","-t","5",video])
 const browser=await chromium.launch({args:["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--use-file-for-fake-video-capture="+video]})
 const context=await browser.newContext({baseURL:"http://localhost:3100",storageState:AUTH_FILE,viewport:{width:390,height:844},permissions:["camera"],serviceWorkers:"block"})
 await quietOverlays(context,env.E2E_OWNER_ID)
 const allowed=new Set(["http://localhost:3100","http://127.0.0.1:3100",backend.origin])
 await context.route("**/*",route=>allowed.has(new URL(route.request().url()).origin)?route.continue():route.abort("blockedbyclient"))
 // Observe the actual media returned by Chromium; don't replace the decoder or
 // camera result. Checking readyState proves tracks stopped after reading.
 await context.addInitScript(()=>{
  const media=navigator.mediaDevices
  if(!media)return
  const get=media.getUserMedia.bind(media)
  const observed:MediaStream[]=[]
  const requests:MediaStreamConstraints[]=[]
  Object.defineProperty(window,"__qaMediaStreams",{value:observed})
  Object.defineProperty(window,"__qaMediaRequests",{value:requests})
  media.getUserMedia=async constraints=>{
   requests.push(constraints??{})
   // Hold completion of the real API call just long enough to inspect the
   // camera workspace deterministically; the actual video/decoder stay real.
   const gate=new Promise<void>(resolve=>{(window as unknown as {__qaReleaseCamera:()=>void}).__qaReleaseCamera=resolve})
   const stream=await get(constraints);observed.push(stream);await gate;return stream
  }
 })
 const page=await context.newPage()
 const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message))
 const db=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}})
 const business="camera-qa-"+randomUUID(),ingredient=business+"-ingredient",label="Synthetic camera olive oil"
 try{
  expect((await db.from("businesses").insert({id:business,owner_id:env.E2E_OWNER_ID,name:"Synthetic camera test",data:{}})).error).toBeNull()
  expect((await db.from("ingredients").insert({id:ingredient,owner_id:env.E2E_OWNER_ID,business_id:business,name:label,category:"ACEITES",data:{unit:"mililitros",pricing:{purchasePrice:10,netContent:500,pricePerUnit:.02}}})).error).toBeNull()
  const r=await page.request.post("/api/barcode/catalog",{data:{op:"link",context:"ingredients",businessId:business,ingredientId:ingredient,identity:{kind:"gtin",canonical:"05701234567899"}}})
  expect(r.status()).toBe(200)
  const before=await db.from("ingredients").select("data").eq("id",ingredient).single();expect(before.error).toBeNull()
  // Reproduce the real regression: the initial document is a non-scanner
  // business screen; the sidebar navigates with Next Link, not a document reload.
  const initial=await page.goto("/business/"+business,{waitUntil:"networkidle"})
  expect(initial?.headers()["permissions-policy"]).toBe("camera=(self), microphone=(), geolocation=()")
  const origin=await page.evaluate(()=>performance.timeOrigin)
  const permissionPolicy=()=>page.evaluate(()=>{
   const policy=(document as Document&{featurePolicy?:{allowsFeature(name:string):boolean};permissionsPolicy?:{allowsFeature(name:string):boolean}}).permissionsPolicy??(document as Document&{featurePolicy?:{allowsFeature(name:string):boolean}}).featurePolicy
   return ["camera","microphone","geolocation"].map(key=>policy?.allowsFeature(key))
  })
  expect(await permissionPolicy()).toEqual([true,false,false])
  const menu=page.getByRole("button",{name:es.sidebar_open_menu,exact:true})
  if(await menu.isVisible())await menu.click()
  await page.locator('[data-tour="nav-/ingredientes"]:visible').click()
  await page.waitForURL(u=>u.pathname==="/ingredientes"&&u.searchParams.get("business")===business)
  expect(await page.evaluate(()=>performance.timeOrigin)).toBe(origin)
  expect(await permissionPolicy()).toEqual([true,false,false])
  const open=page.getByTestId("scanner-open-catalog"),dialog=page.getByTestId("scanner-dialog")
  const mediaRequests=()=>page.evaluate(()=>((window as unknown as {__qaMediaRequests:MediaStreamConstraints[]}).__qaMediaRequests??[]))
  const readState=()=>page.evaluate(()=>{const streams=(window as unknown as {__qaMediaStreams:MediaStream[]}).__qaMediaStreams??[];return streams.map(s=>s.getTracks().map(t=>t.readyState))})
  // Found scans are unconfirmed draft state. Cancel intentionally opens the
  // discard guard; verify both keeping the review and explicitly discarding it.
  const discardReview=async()=>{
   await dialog.getByRole("button",{name:"Cancelar",exact:true}).click()
   await expect(dialog.getByRole("alert")).toHaveText("Se perderán las lecturas sin confirmar.")
   await dialog.getByRole("button",{name:"Seguir revisando",exact:true}).click()
   await expect(dialog.getByRole("heading",{name:label,exact:true})).toBeVisible()
   await dialog.getByRole("button",{name:"Cancelar",exact:true}).click()
   await dialog.getByRole("button",{name:"Descartar borrador",exact:true}).click()
   await expect(dialog).toHaveCount(0)
  }
  for(const entry of ["sidebar","direct"]){
   if(entry==="direct"){
    await page.setViewportSize({width:1280,height:900})
    await page.goto("/ingredientes?business="+business,{waitUntil:"networkidle"})
   }
   expect(await mediaRequests()).toEqual([])
   for(let i=0;i<2;i++){
    await open.click()
    // The modal itself must never start the camera or ask permission.
    expect(await mediaRequests()).toHaveLength(i)
    await expect(dialog).toHaveAttribute("data-scanner-screen","scan")
    await expect(dialog.getByLabel(es.scanner_manual,{exact:true})).toBeVisible()
    await expect(dialog.getByRole("button",{name:es.scanner_camera,exact:true})).toBeInViewport()
    await expect.poll(()=>dialog.evaluate(e=>{const r=e.getBoundingClientRect();return Math.abs(r.x)<2&&Math.abs(r.y)<2&&Math.abs(r.width-innerWidth)<2&&Math.abs(r.height-innerHeight)<2})).toBe(true)
    await dialog.getByRole("button",{name:"Abrir cámara",exact:true}).click()
    const viewfinder=dialog.getByTestId("scanner-viewfinder"),frame=dialog.getByTestId("scanner-frame")
    await expect(viewfinder).toBeVisible();await expect(frame).toBeVisible()
    await expect(dialog).toHaveAttribute("data-camera-active","true")
    await expect.poll(()=>dialog.evaluate(e=>{const r=e.getBoundingClientRect();return Math.abs(r.x)<2&&Math.abs(r.y)<2&&Math.abs(r.width-innerWidth)<2&&Math.abs(r.height-innerHeight)<2})).toBe(true)
    const viewport=page.viewportSize()!,vr=await viewfinder.boundingBox(),fr=await frame.boundingBox()
    expect(vr).not.toBeNull();expect(fr).not.toBeNull()
    expect(vr!.height).toBeGreaterThan(viewport.height*.45)
    expect(fr!.x).toBeGreaterThanOrEqual(vr!.x);expect(fr!.x+fr!.width).toBeLessThanOrEqual(vr!.x+vr!.width+1)
    await expect(dialog.getByLabel(es.scanner_manual,{exact:true})).toBeHidden()
    await expect(dialog.getByRole("button",{name:es.scanner_stop_camera,exact:true})).toBeInViewport()
    await expect.poll(mediaRequests).toHaveLength(i+1)
    await page.evaluate(()=>(window as unknown as {__qaReleaseCamera:()=>void}).__qaReleaseCamera())
    await expect(dialog.getByRole("heading",{name:label,exact:true})).toBeVisible({timeout:30000})
    const requests=await mediaRequests()
    expect(requests).toHaveLength(i+1)
    expect(requests.every(r=>r.audio===false&&!!r.video)).toBe(true)
    await expect.poll(readState).toEqual(Array.from({length:i+1},()=>["ended"]))
    await discardReview()
   }
  }
  for(let i=0;i<2;i++){
   await open.click();await dialog.locator('input[type="file"]').setInputFiles(image)
   await expect(dialog.getByRole("heading",{name:label,exact:true})).toBeVisible({timeout:30000})
   await discardReview()
  }
  expect((await db.from("ingredients").select("data").eq("id",ingredient).single()).data).toEqual(before.data)
  expect(errors).toEqual([])
 }finally{
  await context.close();await browser.close()
  fs.rmSync(video,{force:true})
  await db.from("businesses").delete().eq("id",business)
 }
})
