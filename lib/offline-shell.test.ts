import { afterEach, describe, expect, it, vi } from "vitest"
import { readFileSync } from "node:fs"
import { CURATED_THEMES, LEGACY_THEME_MAP } from "@/lib/theme-colors"

const source = readFileSync("public/offline-shell.js", "utf8")
const html = readFileSync("public/offline-shell.html", "utf8")
function shell(path: string, values: Record<string,string>, dark = false) {
  document.body.innerHTML = html.slice(html.indexOf("<body>")+6,html.indexOf("</body>"))
  window.history.pushState({},"",path)
  localStorage.clear()
  for(const [key,value] of Object.entries(values)) localStorage.setItem(key,value)
  const read = vi.fn((key:string)=>localStorage.getItem(key))
  new Function("localStorage","matchMedia","addEventListener",source)({getItem:read},()=>({matches:dark}),()=>{})
  return {root:document.documentElement,read}
}
afterEach(()=>{localStorage.clear();document.documentElement.classList.remove("dark");document.body.innerHTML=""})

describe("offline shell: product identity, navigation and privacy",()=>{
  it.each([["es","Inventario"],["en","Inventory"],["da","Lager"],["fr","Inventaire"],["pt","Estoque"],["zh","库存"]])("renders %s with selected product language",(language,title)=>{
    const {root,read}=shell("/inventario?business=b1",{app_language:language,theme:"light",main_color_theme:"azul-acero",business_b1_color_theme:"oliva"})
    expect(root.lang).toBe(language)
    expect(root.dataset.displayMode).toBe("light")
    expect(root.dataset.theme).toBe("oliva")
    expect(document.getElementById("module")?.textContent).toBe(title)
    expect(document.querySelector('a[href="/menus?business=b1"]')).toBeTruthy()
    expect(document.querySelector('a[href="/invita"]')).toBeTruthy()
    expect(read.mock.calls.map(x=>x[0]).sort()).toEqual(["app_language","business_b1_color_theme","theme"].sort())
  })
  it.each(CURATED_THEMES.map(x=>x.slug))("supports %s as the selected accent",(slug)=>{
    const {root}=shell("/salon",{theme:"dark",main_color_theme:slug})
    expect(root.dataset.theme).toBe(slug)
    expect(root.classList.contains("dark")).toBe(true)
    expect(root.style.getPropertyValue("--accent")).not.toBe("")
  })
  it.each(Object.entries(LEGACY_THEME_MAP))("maps legacy preference %s",(old,slug)=>{
    expect(shell("/menus",{main_color_theme:old}).root.dataset.theme).toBe(slug)
  })
  it("system respects OS, with unknown preference safely falling back",()=>{
    const {root}=shell("/ficha-tecnica/example",{theme:"system",main_color_theme:"unknown"},true)
    expect(root.classList.contains("dark")).toBe(true)
    expect(root.dataset.theme).toBe("naranja-brasa")
    expect(root.dataset.displayMode).toBe("system")
  })
})
