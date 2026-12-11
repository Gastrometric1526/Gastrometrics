import { afterEach, describe, expect, it } from "vitest"
import { readFileSync } from "fs"
import path from "path"
import { isMarketingRoute, themeBootScript } from "./theme-boot"

// docs/389: el tema se pone antes de pintar (sin destello del papel hueso) y las páginas
// públicas conservan su identidad.
const run = (url: string) => {
  window.history.pushState({}, "", url)
  document.documentElement.removeAttribute("data-theme")
  new Function(themeBootScript())()
  return document.documentElement.getAttribute("data-theme")
}

describe("tema antes del primer pintado", () => {
  afterEach(() => {
    localStorage.clear()
    document.documentElement.classList.remove("dark")
  })

  it("pantalla de la app: el color de la persona", () => {
    localStorage.setItem("main_color_theme", "azul-acero")
    expect(run("/dashboard")).toBe("azul-acero")
  })

  it("dentro de un negocio con color propio: el del negocio (por ruta o por ?business=)", () => {
    localStorage.setItem("main_color_theme", "azul-acero")
    localStorage.setItem("business_b1_color_theme", "oliva")
    expect(run("/business/b1/inventario")).toBe("oliva")
    expect(run("/inventario?business=b1")).toBe("oliva")
  })

  it("negocio que sigue a la persona («user») o el espacio principal: el de la persona", () => {
    localStorage.setItem("main_color_theme", "morado")
    localStorage.setItem("business_b2_color_theme", "user")
    expect(run("/business/b2")).toBe("morado")
    expect(run("/salon?business=main")).toBe("morado")
  })

  it("sin color guardado no pone nada (manda el papel hueso)", () => {
    expect(run("/dashboard")).toBeNull()
  })

  it("páginas públicas: siempre Naranja Brasa y claro, aunque la cuenta tenga otro color", () => {
    localStorage.setItem("main_color_theme", "azul-marino")
    for (const url of ["/", "/planes", "/caracteristicas/costeo", "/software/restaurantes", "/calculadora-food-cost", "/recursos/x"]) {
      document.documentElement.classList.add("dark")
      expect(run(url)).toBe("naranja-brasa")
      expect(document.documentElement.classList.contains("dark")).toBe(false)
    }
    expect(isMarketingRoute("/dashboard")).toBe(false)
  })

  it("layout y ThemeInitializer usan esta misma lista", () => {
    const root = path.join(__dirname, "..")
    expect(readFileSync(path.join(root, "app", "layout.tsx"), "utf8")).toContain("themeBootScript()")
    const init = readFileSync(path.join(root, "components", "theme-initializer.tsx"), "utf8")
    expect(init).toContain('from "@/lib/theme-boot"')
    expect(init).not.toContain("const MARKETING_ROUTE_PATTERNS")
  })
})
