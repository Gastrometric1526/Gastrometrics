/** Repeat settings navigation and reversible list controls without saving
 * any account change, sending an invitation, or invoking checkout. */
import { test, expect, chooseOption } from "./fixtures"
import es from "../../lib/i18n/locales/es"

for (const viewport of [{width:1280,height:900},{width:360,height:780}]) {
 test.describe("shared UI "+viewport.width+"px",()=>{
  test.use({viewport})
  test("all owner settings tabs open and close twice",async({page,errors})=>{
   for(let repeat=0;repeat<2;repeat++){
    await page.goto("/dashboard",{waitUntil:"networkidle"})
    const menu=page.getByRole("button",{name:es.sidebar_open_menu,exact:true})
    if(await menu.isVisible())await menu.click()
    await page.getByRole("button",{name:es.nav_ajustes,exact:true}).click()
    const dialog=page.locator('[role="dialog"]').filter({has:page.locator('[data-tour="settings-tabs"]')})
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole("tab")).toHaveCount(5)
    for(const id of ["appearance","regional","notifications","account","profile"]){
     const tab=dialog.locator("#settings-tab-"+id)
     await tab.click()
     await expect(tab).toHaveAttribute("aria-selected","true")
     const controlled=await tab.getAttribute("aria-controls")
     expect(controlled).toBeTruthy()
     await expect(dialog.locator('[id='+JSON.stringify(controlled)+']')).toBeVisible()
    }
    await dialog.getByRole("button",{name:es.common_cancel,exact:true}).click()
    await expect(dialog).toHaveCount(0)

   }
   expect(errors).toEqual([])
  })
  test("inventory status and search filters change, clear and restore twice",async({page,errors})=>{
   await page.goto("/inventario",{waitUntil:"networkidle"})
   const status=page.getByTestId("inventory-status-filter")
   const active=page.getByTestId("inventory-active-filters")
   const search=page.getByRole("searchbox",{name:es.inventario_search_placeholder,exact:true})
   for(let repeat=0;repeat<2;repeat++){
    await chooseOption(page,status,es.inventario_stat_restock)
    await expect(active).toBeVisible()
    await active.getByRole("button",{name:es.inventario_clear_filters}).click()
    await expect(status).toContainText(es.inventario_filter_all_states)
    await expect(active).toHaveCount(0)
    await search.fill("qa-no-such-inventory-98765")
    await expect(active).toBeVisible()
    await expect(page.getByText(es.inventario_empty_title,{exact:true})).toBeVisible()
    await active.getByRole("button",{name:es.inventario_clear_filters}).click()
    await expect(search).toHaveValue("")
    await expect(active).toHaveCount(0)
   }
   expect(errors).toEqual([])
  })
 })
}
test("desktop recipe Grid/List switches repeatedly",async({page,errors})=>{
 await page.setViewportSize({width:1280,height:900})
 await page.goto("/mis-recetas",{waitUntil:"networkidle"})
 const grid=page.getByRole("button",{name:es.misrecetas_view_grid,exact:true})
 const list=page.getByRole("button",{name:es.misrecetas_view_list,exact:true})
 for(let repeat=0;repeat<2;repeat++){
  await list.click();await expect(list).toHaveAttribute("aria-pressed","true");await expect(grid).toHaveAttribute("aria-pressed","false")
  await grid.click();await expect(grid).toHaveAttribute("aria-pressed","true");await expect(list).toHaveAttribute("aria-pressed","false")
 }
 expect(errors).toEqual([])
})
