import { describe, expect, it, vi } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import translations from "@/lib/i18n/all-translations"
import { SalesReportsNav } from "./sales-reports-nav"

const state = vi.hoisted(() => ({ locale: "es", sales: true as boolean | null, reports: true as boolean | null, member: false }))
vi.mock("@/lib/plan-access", () => ({
  useFeatureAccess: (key: string) => key === "stats_panorama" ? state.reports : state.sales,
  useActiveMembership: () => ({ active: state.member, member: state.member ? {} : null }),
}))
vi.mock("@/contexts/language-context", () => ({
  useLanguage: () => ({ t: (key: string) => (translations[state.locale as keyof typeof translations] as Record<string, string>)[key] ?? key }),
}))
describe("shared Sales and Reports workspace navigation", () => {
  for (const locale of ["es", "en", "da", "fr", "pt", "zh"]) {
    it(`renders both localized destinations, current page and scoped links: ${locale}`, () => {
      Object.assign(state, { locale, sales: true, reports: true, member: false })
      const doc = new DOMParser().parseFromString(renderToStaticMarkup(<SalesReportsNav active="/estadisticas" businessId="test & scope" />), "text/html")
      const links = Array.from(doc.querySelectorAll("nav a"))
      expect(links).toHaveLength(2)
      expect(links[0].getAttribute("href")).toBe("/ventas?business=test%20%26%20scope")
      expect(links[1].getAttribute("href")).toBe("/estadisticas?business=test%20%26%20scope")
      expect(links[1].getAttribute("aria-current")).toBe("page")
      expect(doc.querySelector("nav")?.getAttribute("aria-label")).not.toContain("nav_sales_reports")
      expect(doc.body.textContent).not.toContain("nav_")
    })
  }
  it("does not display reports link to an explicitly restricted team member", () => {
    Object.assign(state, { locale: "es", sales: true, reports: false, member: true })
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(<SalesReportsNav active="/ventas" businessId="main" />), "text/html")
    expect(Array.from(doc.querySelectorAll("nav a")).map(x => x.getAttribute("href"))).toEqual(["/ventas"])
  })
  it("retains plan discovery for an owner without Reports access", () => {
    Object.assign(state, { locale: "es", sales: true, reports: false, member: false })
    const doc = new DOMParser().parseFromString(renderToStaticMarkup(<SalesReportsNav active="/ventas" businessId="main" />), "text/html")
    expect(doc.querySelectorAll("nav a")).toHaveLength(2)
    expect(doc.querySelector('a[href="/estadisticas"] svg.lucide-lock')).not.toBeNull()
  })
})
