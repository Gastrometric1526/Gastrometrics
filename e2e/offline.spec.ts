import { test, expect } from "@playwright/test"

test("installed app opens offline modules and nested deep links without caching account data",async({page,context})=>{
  await page.goto("/")
  await page.evaluate(async()=>{
    await navigator.serviceWorker.ready
    if(!navigator.serviceWorker.controller)await new Promise<void>(resolve=>navigator.serviceWorker.addEventListener("controllerchange",()=>resolve(),{once:true}))
  })
  const before=await page.evaluate(async()=>{
    const cache=await caches.open("gastrometrics-offline-v3")
    return (await cache.keys()).map(x=>new URL(x.url).pathname).sort()
  })
  expect(before).toEqual(["/apple-icon.png","/icon-192x192.png","/icon-512x512.png","/offline-shell.css","/offline-shell.html","/offline-shell.js","/offline-snapshot-store.mjs","/offline-snapshot-view.mjs"])
  await context.setOffline(true)
  try {
    await page.goto("/salon?business=synthetic-local-business")
    await expect(page.locator("#module")).toHaveText("Salón y POS")
    await expect(page.locator("#status")).toHaveText("Sin conexión")
    await page.reload()
    await expect(page).toHaveURL(url=>url.pathname==="/salon"&&url.searchParams.get("business")==="synthetic-local-business")
    const scopedLink=page.locator('#modules a[href="/inventario?business=synthetic-local-business"]')
    await scopedLink.click()
    await expect(page).toHaveURL(url=>url.pathname==="/inventario"&&url.searchParams.get("business")==="synthetic-local-business")
    await expect(page.locator("#module")).toHaveText("Inventario")
    await page.goto("/salon?business=synthetic-local-business")
    await expect(page.locator("#module")).toHaveText("Salón y POS")
    await page.goto("/salon/display")
    await expect(page).toHaveURL(url=>url.pathname==="/salon/display"&&!url.search)
    await expect(page.locator("#module")).toHaveText("Salón y POS")
    // Follow every module link as an ordinary user navigation, no cached private HTML.
    const routes=await page.locator("#modules a").evaluateAll(els=>els.map(x=>({path:x.getAttribute("href")!,label:x.textContent!})))
    expect(routes.length).toBeGreaterThanOrEqual(17)
    for(const {path,label} of routes){
      await page.locator(`#modules a[href="${path}"]`).click()
      await expect(page).toHaveURL(url=>url.pathname+url.search===path)
      await expect(page.locator("#module")).toHaveText(label)
    }
    const after=await page.evaluate(async()=>{
      const cache=await caches.open("gastrometrics-offline-v3")
      return (await cache.keys()).map(x=>new URL(x.url).pathname).sort()
    })
    expect(after).toEqual(before)
  }finally{await context.setOffline(false)}
  await expect(page.locator("#status")).toHaveCount(0,{timeout:15000})
})

for (const [language, status, module] of [
  ["es", "Sin conexión", "Inventario"], ["en", "Offline", "Inventory"],
  ["da", "Ingen forbindelse", "Lager"], ["fr", "Hors ligne", "Inventaire"],
  ["pt", "Sem conexão", "Estoque"], ["zh", "离线", "库存"],
]) {
  test(`offline shell preserves product language and light theme (${language})`, async ({page,context}) => {
    await context.addInitScript(({language})=>{
      localStorage.setItem("app_language",language)
      localStorage.setItem("theme","light")
      localStorage.setItem("main_color_theme","azul-acero")
    },{language})
    await page.goto("/")
    await page.evaluate(async()=>{
      await navigator.serviceWorker.ready
      if(!navigator.serviceWorker.controller) await new Promise<void>(resolve=>navigator.serviceWorker.addEventListener("controllerchange",()=>resolve(),{once:true}))
    })
    await context.setOffline(true)
    try {
      await page.goto("/inventario")
      await expect(page.locator("html")).toHaveAttribute("lang",language)
      await expect(page.locator("html")).toHaveAttribute("data-theme","azul-acero")
      await expect(page.locator("#status")).toHaveText(status)
      await expect(page.locator("#module")).toHaveText(module)
      expect(await page.locator("html").evaluate(el=>getComputedStyle(el).backgroundColor)).toBe("rgb(255, 255, 255)")
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(()=>document.documentElement.clientWidth)+1)
    } finally {await context.setOffline(false)}
  })
}
