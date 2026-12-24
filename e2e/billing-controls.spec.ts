/** Verify displayed plan amounts and reversible payment interval selection.
 * No checkout, plan change, external payment call, or account is created. */
import {test,expect} from "@playwright/test"
import {collectPageErrors,expectNoHorizontalOverflow} from "./helpers"
import {plans} from "../lib/plans"
import es from "../lib/i18n/locales/es"
import en from "../lib/i18n/locales/en"
import da from "../lib/i18n/locales/da"
import fr from "../lib/i18n/locales/fr"
import pt from "../lib/i18n/locales/pt"
import zh from "../lib/i18n/locales/zh"

for(const locale of ["es","en","da","fr","pt","zh"] as const){
 test("all paid plan amounts switch monthly/annual twice: "+locale,async({page,context})=>{
  const errors=collectPageErrors(page),checkout:string[]=[]
  page.on("request",r=>{if(/\/api\/(stripe\/checkout|plan\/set-free)/.test(new URL(r.url()).pathname))checkout.push(new URL(r.url()).pathname)})
  await context.addInitScript(lang=>localStorage.setItem("app_language",lang),locale)
  await page.goto("/planes",{waitUntil:"networkidle"})
  await expect(page.locator("html")).toHaveAttribute("lang",locale)
  const labels={es,en,da,fr,pt,zh}[locale]
  const group=page.getByTestId("billing-interval")
  const monthly=group.getByRole("button",{name:labels.billing_monthly,exact:true})
  const annual=group.getByRole("button",{name:labels.billing_yearly,exact:false})
  await expect(annual).toContainText(labels.billing_two_free)
  await expect(monthly).toHaveAttribute("aria-pressed","true")
  const paid=plans.filter(p=>p.priceUsdCents>0)
  const initialAmounts=await Promise.all(paid.map(p=>page.locator("#plan-"+p.slug).getByTestId("plan-price").innerText()))
  for(let repeat=0;repeat<2;repeat++){
   await annual.click()
   await expect(annual).toHaveAttribute("aria-pressed","true")
   await expect(monthly).toHaveAttribute("aria-pressed","false")
   for(const p of paid){
    const price=page.locator("#plan-"+p.slug).getByTestId("plan-price")
    await expect(price).toContainText("$"+String(p.priceUsdCents/10)+labels.billing_per_year)
   }
   await monthly.click()
   await expect(monthly).toHaveAttribute("aria-pressed","true")
   for(const [index,p] of paid.entries()){
    await expect(page.locator("#plan-"+p.slug).getByTestId("plan-price")).toHaveText(initialAmounts[index],{useInnerText:true})
   }
  }
  await expectNoHorizontalOverflow(page)
  expect(checkout).toEqual([])
  expect(errors).toEqual([])
 })
}
