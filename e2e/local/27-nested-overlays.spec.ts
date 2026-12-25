/** Real controls that the exhaustive census found blocked by the old
 * split Radix focus/dismissal contexts and misplaced calendar arrows.
 * No draft is submitted or invitation sent.
 */
import { test, expect } from "./fixtures"
import es from "../../lib/i18n/locales/es"

for (const viewport of [{width:1280,height:900},{width:360,height:780}]) {
 test.describe("nested overlay regression "+viewport.width+"px",()=>{
  test.use({viewport})
  test("menu calendar: month navigation, a date and reselect all work twice",async({page,errors})=>{
   await page.goto("/menus",{waitUntil:"networkidle"})
   await page.locator('[data-tour="menus-new"]').click()
   const dialog=page.getByRole("dialog").filter({has:page.locator("#serviceDate")})
   const date=dialog.locator("#serviceDate")
   const trigger=dialog.getByRole("button",{name:es.inventario_register_select_date_aria,exact:true})
   for(let repeat=0;repeat<2;repeat++){
    await trigger.click()
    const popup=page.locator('[id='+JSON.stringify(await trigger.getAttribute("aria-controls"))+']')
    const grid=popup.getByRole("grid")
    await expect(grid).toBeVisible()
    const initial=await grid.getAttribute("aria-label")
    const next=popup.getByRole("button",{name:"Go to the Next Month"})
    const prev=popup.getByRole("button",{name:"Go to the Previous Month"})
    await next.click();await expect(grid).not.toHaveAttribute("aria-label",initial!)
    await prev.click();await expect(grid).toHaveAttribute("aria-label",initial!)
    const chosen=grid.getByRole("button",{name:/\b15 de /})
    await chosen.click();await expect(date).toHaveValue(/^15\/\d{2}\/\d{4}$/)
    await expect(popup).toBeHidden();await expect(dialog).toBeVisible()
   }
   await page.keyboard.press("Escape")
   await expect(dialog).toHaveCount(0)
   expect(errors).toEqual([])
  })
  test("team modal: nested access hint works twice without closing parent",async({page,errors})=>{
   await page.goto("/equipo",{waitUntil:"networkidle"})
   await page.locator('[data-tour="equipo-invite"]').click()
   const dialog=page.getByRole("dialog").filter({has:page.locator("#team-email")})
   const hint=dialog.getByRole("button",{name:es.info_hint_label.replace("{about}",es.equipo_field_access_label)})
   for(let repeat=0;repeat<2;repeat++){
    await hint.click()
    await expect(page.getByText(es.equipo_scope_hint,{exact:true})).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(page.getByText(es.equipo_scope_hint,{exact:true})).toBeHidden()
    await expect(dialog).toBeVisible()
   }
   await page.keyboard.press("Escape")
   await expect(dialog).toHaveCount(0)
   expect(errors).toEqual([])
  })
 })
}
