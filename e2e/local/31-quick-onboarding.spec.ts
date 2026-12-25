/** Real app / local disposable database. All six locale/viewport combinations
 * exercise the fast scan dialog; provider responses alone are synthetic. */
import { randomUUID } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import { test, expect, isLocal, localEnv } from "./fixtures"
import { expectNoHorizontalOverflow } from "../helpers"

for(const language of ["es","en","da","fr","pt","zh"])for(const width of [360,1280]){
 test(`quick ingredient onboarding ${language} ${width}px`,async({page,context,errors},testInfo)=>{
  test.skip(!isLocal(),"Local disposable Supabase only")
  const env=localEnv(), admin=createClient(env.NEXT_PUBLIC_SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
  const business="test-quick-ui-"+randomUUID(),canonical="07351353712342"
  try{
   expect((await admin.from("businesses").insert({id:business,owner_id:env.E2E_OWNER_ID,name:"Synthetic quick UI",data:{}})).error).toBeNull()
   await page.setViewportSize({width,height:width===360?780:900})
   await context.addInitScript(lang=>localStorage.setItem("app_language",lang),language)
   await page.route("**/api/barcode/product-hint",r=>r.fulfill({status:200,contentType:"application/json",body:JSON.stringify({status:"found",hint:{source:"open-food-facts",code:canonical,name:"Synthetic packaged juice",brand:"Synthetic",quantityLabel:"2 × 500 ml",content:{amount:1000,unit:"mililitros"}}})}))
   await page.goto("/ingredientes?business="+business)
   await page.waitForFunction(lang=>document.documentElement.lang===lang,language)
   const merma=page.locator('[data-tour="ingredientes-merma-button"]')
   await expect(merma).toBeVisible()
   await page.getByTestId("scanner-open-catalog").click()
   const scanner=page.getByTestId("scanner-dialog")
   await scanner.locator("#scanner-code").fill("7351353712342")
   await scanner.locator('form button[type="submit"]').click()
   // Unknown-link buttons have localized labels, but create is the last action.
   // Find by a durable data attribute, not language-specific text.
   await scanner.getByTestId("scanner-unknown-create").click()
   const quick=page.getByTestId("quick-scanned-ingredient")
   await expect(quick).toBeVisible()
   await expect(quick.getByTestId("quick-scan-public-hint")).toBeVisible()
   await expect(quick.locator("#quick-scan-name")).toHaveValue("")
   await quick.getByTestId("quick-scan-use-hint").click()
   await expect(quick.getByTestId("quick-scan-review-hint")).toBeVisible()
   await quick.getByTestId("quick-scan-review-hint").click()
   await quick.getByTestId("quick-scan-use-hint").click()
   await expect(quick.locator("#quick-scan-content")).toHaveValue("1000")
   await expect(quick.locator("#quick-scan-unit")).toHaveValue("mililitros")
   await quick.locator("#quick-scan-price").fill("50")
   await quick.locator("#quick-scan-supplier").fill("Synthetic supplier")
   await quick.getByTestId("quick-scan-body").evaluate(el=>el.scrollTop=0)
   await quick.locator("#quick-scan-supplier").blur()
   await expect(quick.getByTestId("quick-scan-save-next")).toBeEnabled()
   await expectNoHorizontalOverflow(page)
   expect(await quick.evaluate(el=>el.scrollWidth>el.clientWidth+1)).toBe(false)
   const body=await quick.getByTestId("quick-scan-body").boundingBox(),footer=await quick.getByTestId("quick-scan-save-next").boundingBox()
   expect(body).not.toBeNull();expect(footer).not.toBeNull()
   expect(body!.y+body!.height).toBeLessThanOrEqual(footer!.y+1)
   await page.screenshot({path:testInfo.outputPath("quick-scan-visible.png")})
   await quick.locator("summary").click()
   await expect(quick.getByTestId("quick-scan-full-form")).toBeVisible()
   await quick.getByTestId("quick-scan-full-form").click()
   await expect(page.locator('[data-journey="ing-dialog"]')).toBeVisible()
   await expect(page.locator('[data-journey="ing-next"]')).toBeEnabled()
   expect(errors).toEqual([])
  }finally{await admin.from("businesses").delete().eq("id",business)}
 })
}
