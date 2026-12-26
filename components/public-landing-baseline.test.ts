import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { featurePages } from "@/lib/feature-pages"
import { industryPages } from "@/lib/industry-pages"
import { resourceArticles } from "@/lib/resource-articles"
import manifest from "../manual/public-landing-baseline-provenance.json"

const languages = ["es", "en", "da", "fr", "pt", "zh"]
const screens = ["dashboard", "ingredientes", "mis-recetas", "ficha", "precio", "inventario", "reportes", "menus", "ordenes", "mep", "pos", "horario", "finanzas", "importar"]
const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex")

describe("authentic localized landing baseline", () => {
  it("publishes only the 257 visually accepted synthetic assets from the exact capture tree", () => {
    expect(manifest.syntheticOnly).toBe(true)
    expect(manifest.captureSourceTree).toBe("b00290f6fec52e1e0748ef6c4327333bdcd9260f")
    const expected = languages.flatMap(lang => [
      ...screens.flatMap(screen => ["desk-", "phone-", "phone-nav-"].map(prefix => `public/landing/${lang}/${prefix}${screen}.webp`)),
      `public/landing/${lang}/pdf-ficha.webp`,
    ]).filter(path => path !== "public/landing/en/desk-dashboard.webp").sort()
    expect(manifest.captures.map(c => c.path).sort()).toEqual(expected)
    for (const entry of manifest.captures) {
      const bytes = readFileSync(entry.path)
      expect(bytes.length).toBe(entry.bytes)
      expect(hash(bytes)).toBe(entry.sha256)
      expect(bytes.subarray(0, 4).toString()).toBe("RIFF")
      expect(bytes.subarray(8, 12).toString()).toBe("WEBP")
      if (entry.path.includes("/desk-")) expect([entry.width, entry.height]).toEqual([1280, 900])
      if (/\/phone-(?!nav-)/.test(entry.path)) expect([entry.width, entry.height]).toEqual([390, 844])
      if (entry.path.includes("/phone-nav-")) expect(entry.width).toBe(390)
    }
  })
  it("retains the unreferenced legacy English dashboard, never installing a white frame", () => {
    expect(manifest.rejected).toHaveLength(1)
    const [rejected] = manifest.rejected
    expect(rejected.sourceFile).toBe("en/desk-dashboard.jpg")
    expect(rejected.retainedPath).toBe("public/landing/en/desk-dashboard.webp")
    expect(hash(readFileSync(rejected.retainedPath))).toBe(rejected.retainedSha256)
    // Dynamic public image choices are bounded by these three feature/industry/article registries.
    const screensInUse = [
      ...featurePages.flatMap(page => page.screenshots.map(shot => shot.screen)),
      ...industryPages.map(page => page.screen),
      ...resourceArticles.flatMap(article => [article.screen?.screen, article.card?.screen]),
    ]
    expect(screensInUse).not.toContain("dashboard")
    for (const file of ["components/auth-shell.tsx", "components/about-content.tsx", "components/recursos-content.tsx", "components/landing-home.tsx", "components/landing-sections.tsx"]) {
      const code = readFileSync(file, "utf8")
      expect(code).not.toMatch(/(?:screen|id)\s*[:=]\s*["']dashboard["']/)
    }
  })
})
