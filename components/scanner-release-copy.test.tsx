import { describe,expect,it,vi } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import translations from "@/lib/i18n/all-translations"
import { SUPPORTED_LANGUAGES,type LanguageCode } from "@/lib/i18n/translations"
import { SCANNER_RELEASE_READY } from "@/lib/scanner-publication"
import { scannerReleaseCopy } from "@/lib/i18n/scanner-release-copy"
import { LandingScannerRelease,LandingPlansSummary } from "./landing-home"
import { PlansComparison } from "./plans-comparison"

const lang=vi.hoisted(()=>({value:"es" as LanguageCode}))
vi.mock("@/contexts/language-context",()=>({useLanguage:()=>({
  language:lang.value,t:(key:string)=>(translations[lang.value] as Record<string,string>)[key]??key,
})}))
const dom=(node:React.ReactNode)=>new DOMParser().parseFromString(renderToStaticMarkup(node),"text/html")
describe("scanner publication surface",()=>{
  for(const {code} of SUPPORTED_LANGUAGES){
    it(`renders only verified release copy with correct plan columns: ${code}`,()=>{
      lang.value=code
      const copy=scannerReleaseCopy(code)
      const landing=dom(<LandingScannerRelease/>)
      const matrix=dom(<PlansComparison/>)
      const planSummary=dom(<LandingPlansSummary/>)
      const card=landing.querySelector("[data-testid=landing-scanner-release]")
      const group=matrix.querySelector("[data-testid=scanner-plan-comparison]")
      if(!SCANNER_RELEASE_READY){
        expect(card).toBeNull();expect(group).toBeNull()
        for(const text of copy.plans)expect(planSummary.body.textContent).not.toContain(text)
      }else{
        expect(card?.textContent).toContain(copy.landingTitle)
        expect(card?.textContent).toContain(copy.landingNote)
        expect(group?.querySelectorAll('th[scope="row"]')).toHaveLength(5)
        for(const row of Array.from(group!.querySelectorAll("tr")).slice(1))expect(row.querySelectorAll("td")).toHaveLength(5)
        expect(group?.querySelector("tr:nth-child(2) td")?.textContent).toBe("10")
        for(const text of copy.plans)expect(planSummary.body.textContent).toContain(text)
      }
    })
  }
})
