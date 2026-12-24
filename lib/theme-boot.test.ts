import { afterEach, describe, expect, it } from "vitest"
import { readFileSync } from "fs"
import path from "path"
import { applyDisplayPreference, isMarketingRoute, themeBootScript } from "./theme-boot"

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
    document.documentElement.removeAttribute("data-display-mode")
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

  it("sin color guardado aplica Naranja Brasa y Sistema", () => {
    expect(run("/dashboard")).toBe("naranja-brasa")
    expect(document.documentElement.dataset.displayMode).toBe("system")
  })

  it.each(["light", "system", "dark"] as const)("conserva modo %s y color personal y de negocio", (mode) => {
    localStorage.setItem("theme", mode)
    localStorage.setItem("main_color_theme", "morado")
    localStorage.setItem("business_b1_color_theme", "oliva")
    for (const resolvedDark of [false, true]) {
      document.documentElement.classList.toggle("dark", resolvedDark)
      expect(run("/business/b1")).toBe("oliva")
      expect(document.documentElement.dataset.displayMode).toBe(mode)
      expect(document.documentElement.classList.contains("dark")).toBe(resolvedDark)
      expect(run("/dashboard")).toBe("morado")
      expect(localStorage.getItem("theme")).toBe(mode)
    }
  })

  it("normaliza los colores legados antes de hidratar", () => {
    localStorage.setItem("main_color_theme", "purple")
    expect(run("/dashboard")).toBe("morado")
    localStorage.setItem("main_color_theme", "invalid")
    expect(run("/dashboard")).toBe("naranja-brasa")
  })

  it("cambiar Claro a Sistema en OS claro actualiza el marcador sin cambiar clases ni persistencia", () => {
    localStorage.setItem("theme", "light")
    run("/dashboard")
    const root = document.documentElement
    applyDisplayPreference(root, "system", false)
    expect(root.dataset.displayMode).toBe("system")
    expect(root.classList.contains("dark")).toBe(false)
    applyDisplayPreference(root, "light", true)
    expect(root.dataset.displayMode).toBe("marketing")
    expect(localStorage.getItem("theme")).toBe("light")
  })

  it("páginas públicas: siempre Naranja Brasa y claro, aunque la cuenta tenga otro color", () => {
    localStorage.setItem("main_color_theme", "azul-marino")
    for (const url of ["/", "/planes", "/caracteristicas/costeo", "/software/restaurantes", "/calculadora-food-cost", "/recursos/x"]) {
      document.documentElement.classList.add("dark")
      expect(run(url)).toBe("naranja-brasa")
      expect(document.documentElement.classList.contains("dark")).toBe(false)
      expect(document.documentElement.dataset.displayMode).toBe("marketing")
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
