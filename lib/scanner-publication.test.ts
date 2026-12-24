import { describe,expect,it } from "vitest"
import { SUPPORTED_LANGUAGES } from "@/lib/i18n/translations"
import { plans } from "@/lib/plans"
import { SCANNER_RELEASE_COPY, scannerComparisonValues, scannerPlanCopy, scannerReleaseCopy } from "@/lib/i18n/scanner-release-copy"
import { scannerPublicationEnabled, SCANNER_RELEASE_READY, SCANNER_RELEASE_VERSION } from "@/lib/scanner-publication"
import { CHANGELOG, SCANNER_CHANGELOG_ENTRY } from "@/lib/changelog"
import { LATEST_CHANGELOG_VERSION } from "@/lib/changelog-version"
import { parseTourHref, TOUR_PAGES } from "@/lib/tour-links"

describe("scanner publication requires explicit verified release",()=>{
  it("fails closed unless the exact release flag is enabled",()=>{
    for(const value of [undefined,"","false","1","TRUE","preview"])expect(scannerPublicationEnabled(value)).toBe(false)
    expect(scannerPublicationEnabled("true")).toBe(true)
    expect(CHANGELOG.some(e=>e.version===SCANNER_RELEASE_VERSION)).toBe(SCANNER_RELEASE_READY)
    expect(LATEST_CHANGELOG_VERSION).toBe(CHANGELOG[0].version)
  })
  it("has a real tutorial link and six complete independently translated copies",()=>{
    const {path,slug}=parseTourHref(SCANNER_CHANGELOG_ENTRY.tutorialHref!)
    expect(slug&&TOUR_PAGES[slug]).toBe(path)
    expect(path).toBe("/ingredientes")
    const locales=SUPPORTED_LANGUAGES.map(x=>x.code)
    expect(Object.keys(SCANNER_RELEASE_COPY).sort()).toEqual([...locales].sort())
    for(const lang of locales){
      const c=scannerReleaseCopy(lang)
      expect(c.rows).toHaveLength(5);expect(c.plans).toHaveLength(5);expect(c.news).toHaveLength(4);expect(c.steps).toHaveLength(3)
      expect(Object.keys(c.contexts).sort()).toEqual(["compras","ingredientes","inventario","ocr","salon","ventas"])
      const all=[c.landingTitle,c.landingIntro,c.landingNote,c.planGroup,c.planNote,...c.rows,...c.plans,c.newsTitle,...c.news,...c.steps,...Object.values(c.contexts).flatMap(x=>[x.title,x.description])]
      expect(all.every(s=>typeof s==="string"&&s.trim().length>1)).toBe(true)
      expect(c.planNote).toContain("10")
      expect(SCANNER_CHANGELOG_ENTRY.content[lang].items).toEqual(c.news)
      for(const plan of plans)expect(scannerPlanCopy(lang,plan.slug)).toBeTruthy()
    }
    expect(new Set(locales.map(l=>scannerReleaseCopy(l).landingTitle)).size).toBe(6)
    expect(new Set(locales.map(l=>scannerReleaseCopy(l).contexts.ingredientes.description)).size).toBe(6)
  })
  it("reflects approved plan gates without changing prices or entitlements",()=>{
    expect(plans.map(scannerComparisonValues)).toEqual([
      [10,false,false,false,false],
      [true,true,false,false,false],
      [true,true,true,true,false],
      [true,true,true,true,true],
      [true,true,true,true,true],
    ])
    expect(plans.map(p=>p.priceUsdCents)).toEqual([0,1500,3500,7000,12000])
    expect(plans.map(p=>p.maxBusinesses)).toEqual([1,1,1,2,5])
    expect(plans.map(p=>p.maxUsers)).toEqual([1,1,1,2,5])
    expect(scannerPlanCopy("es","unknown")).toBeNull()
  })
})
