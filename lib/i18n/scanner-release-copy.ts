import copy from "./scanner-release-copy.json"
import type { LanguageCode } from "./translations"
import type { Plan } from "@/lib/plans"

export type ScannerGuideContext = "ingredientes" | "inventario" | "compras" | "ventas" | "salon" | "ocr"
export type ScannerReleaseCopy = {
  landingTitle:string; landingIntro:string; landingNote:string; planGroup:string; planNote:string
  rows:string[]; plans:string[]; newsTitle:string; news:string[]; steps:string[]
  contexts:Record<ScannerGuideContext,{title:string;description:string}>
}
export const SCANNER_RELEASE_COPY: Record<LanguageCode, ScannerReleaseCopy> = copy
export const scannerReleaseCopy=(language:LanguageCode)=>SCANNER_RELEASE_COPY[language]
const PLAN_SLUGS=["foodie","home-cook","chef-de-partie","sous-chef","chef-ejecutivo"] as const
export function scannerPlanCopy(language:LanguageCode, slug:string):string|null {
  const idx=PLAN_SLUGS.findIndex(x=>x===slug)
  return idx<0?null:scannerReleaseCopy(language).plans[idx]
}
export const SCANNER_FOODIE_TRIAL=10
/** Copy row values are a public summary of approved plan entitlement, not an access grant.
 * Verify against server scanner authorization before enabling the release publication gate. */
export function scannerComparisonValues(plan:Plan):(boolean|number)[] {
  const has=(feature:Plan["unlockedFeatures"][number])=>plan.unlockedFeatures.includes(feature)
  const sell=has("manual_sales") && has("pos")
  return [
    plan.slug==="foodie"?SCANNER_FOODIE_TRIAL:true,
    has("purchase_orders_manual"),
    has("inventory"),
    sell,
    has("stats_finance") && has("pos_pro") && has("purchase_orders_manual"),
  ]
}
