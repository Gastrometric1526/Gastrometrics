import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { getMinimumPlanForFeature } from "@/lib/plan-access"
import es from "@/lib/i18n/locales/es"

const read = (path: string) => readFileSync(path, "utf8")

// docs/440: el botón de las pantallas bloqueadas decía «o pruébalo sin cuenta» porque usaba un
// texto de la portada. Lo que se ve dentro de la app no puede depender de la página de inicio.
describe("pantallas bloqueadas por el plan", () => {
  it("no usan textos de la portada", () => {
    for (const file of ["components/feature-locked.tsx", "components/business-lock-overlay.tsx"]) {
      expect(read(file), file).not.toMatch(/t\("landing_/)
      expect(read(file), file).toContain('t("featurelocked_see_plans")')
    }
  })

  it("muestran el precio en el idioma de la persona", () => {
    expect(read("components/feature-locked.tsx").match(/getLocalizedPlan\(requiredPlan, language\)/g)).toHaveLength(2)
  })

  it("sin sesión mandan a iniciar sesión, nunca hablan de «tu plan»", () => {
    expect(read("components/feature-locked.tsx")).toContain("<AuthGuard>{page}</AuthGuard>")
  })

  it("el plan escrito en el texto es el que de verdad abre la función", () => {
    expect(es.plan_locked_title).toContain(getMinimumPlanForFeature("stats_panorama")!.name)
    expect(es.ventas_locked_desc).toContain(getMinimumPlanForFeature("invoices")!.name)
    expect(es.ventas_locked_desc).toContain(getMinimumPlanForFeature("manual_sales")!.name)
    expect(es.pos_locked_title).toContain(getMinimumPlanForFeature("pos")!.name)
    expect(es.equipo_locked_desc).toContain(getMinimumPlanForFeature("team")!.name)
  })
})
