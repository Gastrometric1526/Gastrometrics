import { createHash } from "node:crypto"
import { readFileSync, existsSync } from "node:fs"
import { describe, expect, it, vi } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import { type LanguageCode } from "@/lib/i18n/translations"
import { publicCaptureCopy } from "@/lib/i18n/public-capture-copy"
import manifest from "../manual/public-landing-capture-manifest.json"
import { VerifiedPublicCapture } from "./verified-public-capture"

const language = vi.hoisted(() => ({ value: "es" as LanguageCode }))
vi.mock("@/contexts/language-context", () => ({ useLanguage: () => ({ language: language.value }) }))
const langs = ["es", "en", "da", "fr", "pt", "zh"] as const
const kinds = ["catalog", "inventory", "receiving", "pos", "guide"] as const

describe("reviewed public workflow screenshots", () => {
  it("has the exact 36 reviewed synthetic files and reproduces all recorded checksums", () => {
    expect(manifest.syntheticOnly).toBe(true)
    expect(manifest.sourceTree).toBe("8af6cb234a1bd823b28cdf59eb21303f39a252bc")
    expect(manifest.captures).toHaveLength(36)
    const expected = langs.flatMap(lang => [
      ...kinds.filter(kind => kind !== "guide").map(kind => `public/landing/${lang}/desk-scan-${kind}.webp`),
      `public/landing/${lang}/desk-guide-waste.webp`,
      `public/landing/${lang}/phone-guide-waste.webp`,
    ]).sort()
    expect(manifest.captures.map(c => c.output).sort()).toEqual(expected)
    for (const entry of manifest.captures) {
      expect(existsSync(entry.output)).toBe(true)
      const bytes = readFileSync(entry.output)
      expect(bytes.length).toBe(entry.bytes)
      expect(createHash("sha256").update(bytes).digest("hex")).toBe(entry.outputSha256)
      expect(entry.width).toBe(entry.output.includes("phone-") ? 360 : 1280)
      expect(entry.height).toBe(entry.output.includes("phone-") ? 780 : 900)
    }
  })
  for (const lang of langs) for (const kind of kinds) it(`${lang}: ${kind} uses the right asset, complete localized alt and demo caption`, () => {
    language.value = lang
    const node = new DOMParser().parseFromString(renderToStaticMarkup(<VerifiedPublicCapture kind={kind} />), "text/html")
    const img = node.querySelector("img")!
    expect(img.getAttribute("src")).toBe(`/landing/${lang}/desk-${kind === "guide" ? "guide-waste" : "scan-"+kind}.webp`)
    expect(img.getAttribute("alt")).toBe(publicCaptureCopy(lang).alt[kind])
    expect(node.querySelector("figcaption")?.textContent).toBe(publicCaptureCopy(lang).example)
    expect(img.getAttribute("alt")!.length).toBeGreaterThan(10)
    if (kind === "guide") expect(node.querySelector("source")?.getAttribute("srcset")).toBe(`/landing/${lang}/phone-guide-waste.webp`)
    else expect(node.querySelector("source")).toBeNull()
  })
})
