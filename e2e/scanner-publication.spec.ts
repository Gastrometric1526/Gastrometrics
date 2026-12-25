/** Test the published-facing copy in an actual browser, not a component stub.
 * The test flag must equal the flag used to build the local Next app. */
import {test,expect} from "@playwright/test"
import {collectPageErrors,expectNoHorizontalOverflow} from "./helpers"
import copy from "../lib/i18n/scanner-release-copy.json"
const ready=process.env.NEXT_PUBLIC_SCANNER_RELEASE_READY==="true"
for(const locale of ["es","en","da","fr","pt","zh"] as const){
 test("scanner publication surface: "+locale,async({page,context})=>{
  const errors=collectPageErrors(page),privateReads:string[]=[]
  // A fresh anonymous browser must not even request private operational data.
  page.on("request",r=>{if(/\/rest\/v1\/(businesses|business_members|ingredients|recipes|menus|inventory_items|purchase_orders|products|sales_imports)(?:[/?]|$)/.test(new URL(r.url()).pathname))privateReads.push(new URL(r.url()).pathname)})
  await context.addInitScript(lang=>localStorage.setItem("app_language",lang),locale)
  await page.goto("/",{waitUntil:"networkidle"})
  await expect(page.locator("html")).toHaveAttribute("lang",locale)
  const data=copy[locale],landing=page.getByTestId("landing-scanner-release")
  if(ready){
   await expect(landing.getByRole("heading",{name:data.landingTitle,exact:true})).toBeVisible()
   await expect(landing).toContainText(data.landingIntro)
   await expect(landing).toContainText(data.landingNote)
  }else await expect(landing).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
  await page.goto("/planes",{waitUntil:"networkidle"})
  await expect(page.locator("html")).toHaveAttribute("lang",locale)
  const group=page.getByTestId("scanner-plan-comparison")
  if(ready){
   await expect(group.locator('th[scope="row"]')).toHaveText(data.rows)
   for(const row of await group.locator('tr').all().then(r=>r.slice(1)))await expect(row.locator("td")).toHaveCount(5)
   await expect(group.locator("tr").nth(1).locator("td").first()).toHaveText("10")
   for(const [i,slug] of ["foodie","home-cook","chef-de-partie","sous-chef","chef-ejecutivo"].entries()){
    await expect(page.locator("#plan-"+slug)).toContainText(data.plans[i])
   }
   await expect(page.getByText(data.planNote,{exact:true})).toBeVisible()
  } else await expect(group).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
  expect(privateReads).toEqual([])
  expect(errors).toEqual([])
 })
}
