import { describe, expect, it, vi } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import translations from "@/lib/i18n/all-translations"
import { getFeaturePage } from "@/lib/feature-pages"
import { LandingEcosystemFlow } from "./landing-home"

const language = vi.hoisted(() => ({ value: "es" }))
vi.mock("@/contexts/language-context", () => ({
  useLanguage: () => ({
    language: language.value,
    t: (key: string) => (translations[language.value as keyof typeof translations] as Record<string, string>)[key] ?? key,
  }),
}))

describe("landing: one connected workflow", () => {
  for (const locale of ["es", "en", "da", "fr", "pt", "zh"]) {
    it(`renders all five accessible workflow steps, feature links and plan labels in ${locale}`, () => {
      language.value = locale
      const markup = renderToStaticMarkup(<LandingEcosystemFlow />)
      const doc = new DOMParser().parseFromString(markup, "text/html")
      const section = doc.querySelector("#ecosistema")!
      expect(section.getAttribute("aria-labelledby")).toBe("workflow-title")
      expect(section.querySelector("h2")?.textContent).not.toContain("hp_story")
      const list = section.querySelector("ol")!
      expect(list.querySelectorAll("li")).toHaveLength(5)
      const links = Array.from(list.querySelectorAll("a"))
      expect(links).toHaveLength(5)
      links.forEach((a, i) => {
        expect(getFeaturePage(a.getAttribute("href")!.split("/").at(-1)!)).toBeTruthy()
        const text = a.textContent || ""
        expect(text).not.toMatch(/hp_story|hp_workflow|eco_node/)
        expect(text).toContain((translations[locale as keyof typeof translations] as Record<string, string>)[`hp_workflow_title${i + 1}`])
        expect(a.className).toContain("focus-visible:outline")
      })
      expect(links[1].textContent).toContain("Chef de Partie")
      expect(links[2].textContent).toContain("Home Cook")
      expect(links[4].textContent).toContain("Sous Chef")
      const tools = section.querySelector("[data-testid=landing-release-tools]")!
      expect(tools.querySelectorAll("a")).toHaveLength(4)
      for (const link of tools.querySelectorAll("a")) {
        expect(getFeaturePage(link.getAttribute("href")!.split("/").at(-1)!)).toBeTruthy()
        expect(link.textContent).not.toContain("public_release_")
      }
      // One column before lg, five in desktop view, no carousel/reordered data.
      expect(list.className).toContain("lg:grid-cols-5")
    })
  }
})
