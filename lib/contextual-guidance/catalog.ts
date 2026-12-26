import raw from "./catalog.json"
import type { LanguageCode } from "@/lib/i18n/translations"
import {plans,getBusinessCreationLimit,type FeatureKey} from "@/lib/plans"
import {planFeaturesFor} from "@/lib/team-access"
import type { TeamPart, TeamPdfKind } from "@/lib/team-parts"
import type { HelpEntry } from "@/lib/support/core"
export type GuideMode = "context" | "manual" | "referral"
export interface Guide {
  id: string; mode: GuideMode; event: string; condition: string; title: string; body: string
  accessLabel: string; area: string; chapter: string; sections: Partial<Record<LanguageCode,string>>
}
export const GUIDES: readonly Guide[] = raw as Guide[]
export const GUIDE_BY_ID = new Map(GUIDES.map(g => [g.id,g]))
type Requirement = { all?: FeatureKey[]; any?: FeatureKey[]; parts?: TeamPart[]; pdf?: [TeamPdfKind,"export"|"admin"]; owner?: true; member?: true; admin?: true }
const groupRequirements: Record<string, Requirement> = {
  ingredientes: {all:["ingredients"]}, ficha:{all:["recipes"]}, subrecetas:{all:["recipes"]},
  barra:{all:["recipes","ingredients"]}, inventario:{all:["inventory"]}, menus:{all:["menus"]},
  compras:{all:["purchase_orders_manual"]}, ventas:{any:["manual_sales","sales_history","invoices","pos"]},
  salon:{all:["pos"]}, reportes:{all:["stats_panorama"]}, pdfs:{all:["pdf_export"]},
  equipo:{all:["team"],owner:true}, planes:{owner:true}, invita:{owner:true}, invitado:{member:true}, formulas:{all:["recipes"],parts:["info.costs"]}, admin:{admin:true,owner:true},
}
const req: Record<string, Requirement> = {
  "bienvenida-03":{all:["recipes"],parts:["info.costs"]}, "bienvenida-04":{all:["ingredients","recipes"]},
  "cuenta-03":{owner:true}, "cuenta-04":{owner:true}, "cuenta-07":{owner:true},
  "ingredientes-06":{all:["ingredients","merma"]},"ingredientes-07":{all:["ingredients","merma","merma_custom"]},
  "ingredientes-11":{all:["recipes"]},"ingredientes-12":{all:["recipes"]},"ingredientes-13":{all:["recipes"],pdf:["recipe","export"]},
  "ingredientes-15":{all:["ingredients","recipes"]},
  "ficha-04":{all:["recipes"],parts:["info.costs"]},"ficha-05":{all:["recipes"],parts:["info.costs"]},
  "ficha-06":{all:["recipes"],parts:["info.costs"]},"ficha-07":{all:["recipes"],parts:["info.costs"]},
  "ficha-08":{all:["recipes"],parts:["info.costs"]},"ficha-09":{all:["recipes"],parts:["info.costs"]},
  "subrecetas-04":{all:["recipes"],parts:["info.costs"]},"subrecetas-05":{all:["recipes"],parts:["info.costs"]},
  "barra-02":{all:["ingredients"]},"barra-03":{all:["recipes"]},"barra-04":{all:["recipes"]},"barra-05":{all:["recipes"],parts:["info.costs"]},"barra-06":{all:["inventory"]},"barra-07":{all:["stats_panorama","stats_finance"],parts:["info.costs"]},
  "inventario-05":{all:["inventory"],owner:true},"inventario-06":{all:["inventory"],parts:["info.costs"]},
  "inventario-10":{all:["inventory"],pdf:["inventory","export"]},"inventario-11":{all:["inventory"],pdf:["inventory","export"]},
  "menus-04":{all:["menus","mep"]},"menus-05":{all:["mep"]},"menus-06":{all:["mep"]},"menus-07":{all:["mep","menus"]},"menus-08":{all:["menus"],pdf:["menu","export"]},
  "compras-07":{all:["purchase_orders_manual"],pdf:["purchase_order","export"]},
  "compras-08":{all:["purchase_orders_manual"],parts:["info.costs"]},"compras-09":{all:["purchase_orders_manual","stats_finance"],parts:["info.costs"]},
  "ventas-02":{all:["manual_sales"]},"ventas-03":{all:["pos_pro"],parts:["pos.orders"]},"ventas-04":{all:["cash_up"]},
  "ventas-05":{all:["invoices"]},"ventas-06":{any:["manual_sales","pos"]},"ventas-07":{all:["invoices"]},"ventas-08":{all:["manual_sales","sales_history"]},"ventas-09":{all:["sales_history"]},
  "ventas-10":{all:["sales_history","pdf_admin"],pdf:["sales_history","admin"],parts:["info.costs"]},"ventas-11":{any:["manual_sales","pos"]},
  "salon-03":{all:["pos_pro"],parts:["pos.settings"]},"salon-04":{all:["pos_pro"],parts:["pos.floor_day"]},"salon-05":{all:["pos"],parts:["pos.orders"]},"salon-06":{all:["pos_pro"],parts:["pos.kitchen"]},
  "salon-07":{all:["bookings"]},"salon-08":{all:["bookings"]},"salon-09":{all:["pos_pro"],parts:["pos.orders"]},"salon-10":{all:["pos"],parts:["pos.void"]},"salon-11":{all:["pos"],parts:["pos.charge"]},"salon-12":{all:["pos"],parts:["pos.receipts"]},
  "salon-13":{all:["pos_pro","team"],owner:true},"salon-14":{all:["team","pos_pro"],parts:["pos.schedule"]},"salon-15":{all:["pos_pro","menus"],parts:["pos.orders"]},"salon-16":{all:["pos"],parts:["pos.orders"]},
  "reportes-03":{all:["stats_finance"],parts:["info.costs"]},"reportes-04":{all:["stats_panorama","stats_finance","sales_history"],parts:["info.costs"]},"reportes-06":{all:["stats_finance"],parts:["info.costs"]},"reportes-07":{all:["stats_finance","team"],owner:true},
  "reportes-08":{all:["stats_panorama"],parts:["info.costs"]},"reportes-09":{all:["stats_panorama","merma"],parts:["info.costs"]},"reportes-10":{all:["stats_panorama"],pdf:["reports","export"]},
  "invita-04":{},"equipo-01":{any:["team"],owner:true},
  "extra-01":{all:["ingredients","price_import"],parts:["info.costs"]},"extra-02":{all:["ingredients"]},"extra-03":{all:["ingredients"],pdf:["inventory","export"]},"extra-04":{all:["ingredients"],owner:true},
  "extra-05":{all:["inventory"]},"extra-06":{all:["pos"]},"extra-07":{all:["team","pdf_admin"],owner:true},"extra-08":{all:["stats_panorama"],pdf:["reports","export"]},"extra-09":{all:["team"],owner:true},
}
export const requirementFor = (g:Guide):Requirement => req[g.id] ?? groupRequirements[g.chapter] ?? {}
export type GuideAccess = { feature:(f:FeatureKey)=>boolean; part:(p:TeamPart)=>boolean; pdf:(k:TeamPdfKind,l:"export"|"admin")=>boolean; member:boolean; admin:boolean; branding?:boolean; businessCreation?:boolean }
export function guideAllowed(g:Guide, a:GuideAccess):boolean {
  const r=requirementFor(g)
  if (g.id==="extra-07"&&a.branding!==true)return false
  if (g.id==="cuenta-03"&&a.businessCreation!==true)return false
  if (g.chapter==="admin"&&!a.admin || r.admin&&!a.admin||r.owner&&a.member||r.member&&!a.member) return false
  return (!r.all||r.all.every(a.feature))&&(!r.any||r.any.some(a.feature))&&(!r.parts||r.parts.every(a.part))&&(!r.pdf||a.pdf(...r.pdf))
}
export function lockedFeatures(g:Guide,a:GuideAccess):FeatureKey[] {
  const r=requirementFor(g)
  return [...(r.all??[]).filter(f=>!a.feature(f)),...((r.any??[]).some(a.feature)?[]:r.any??[])]
}

/** Minimum owner plan satisfying ALL requirements, including at least one of alternatives.
 * Never advertise a higher plan for merely a member permission or unavailable scope. */
export function minimumGuidePlan(g:Guide):string|null {
 const r=requirementFor(g)
 if(r.admin||r.member)return null
 const always=new Set<FeatureKey>(["ingredients","recipes","pdf_export"])
 const match=(plan:typeof plans[number],f:FeatureKey)=>always.has(f)||planFeaturesFor(f).some(k=>plan.unlockedFeatures.includes(k))
 return plans.find(p=>!p.comingSoon&&(!r.all||r.all.every(f=>match(p,f)))&&(!r.any||r.any.some(f=>match(p,f)))&&(!r.pdf||match(p,r.pdf[1]==="admin"?"pdf_admin":"pdf_export"))&&(g.id!=="cuenta-03"||getBusinessCreationLimit(p)>0)&&(g.id!=="extra-07"||["sous-chef","chef-ejecutivo"].includes(p.slug)))?.name??null
}
const priorities:Record<string,string[]> = {
 restaurant:["ingredientes","ficha","inventario","menus","compras","ventas","salon","reportes","equipo"],
 cafe:["ingredientes","barra","ficha","inventario","ventas","salon","compras","reportes"],
 bakery:["ficha","subrecetas","ingredientes","compras","inventario","menus","ventas","salon"],
 catering:["ficha","menus","salon","compras","ingredientes","inventario","ventas","reportes"],
 food_truck:["ficha","ingredientes","inventario","ventas","salon","compras","reportes"],
 bar:["barra","ingredientes","inventario","salon","ventas","reportes"],
 hotel:["cuenta","ingredientes","ficha","subrecetas","compras","inventario","menus","salon","equipo","reportes"],
 cloud_kitchen:["ficha","subrecetas","ingredientes","inventario","menus","compras","ventas","reportes"],
 personal_chef:["ficha","menus","salon","compras","ingredientes","ventas","pdfs"],
 other:["ingredientes","ficha","subrecetas","inventario","compras","menus","ventas","reportes"],
}
const aliases:Record<string,string>={restaurante:"restaurant",cafeteria:"cafe",panaderia:"bakery",pasteleria:"bakery",food_truck:"food_truck",bar_pub:"bar",hotel_resort:"hotel",cocina_en_la_nube:"cloud_kitchen",dark_kitchen:"cloud_kitchen",chef_personal:"personal_chef",pizzeria:"restaurant",comida_rapida:"food_truck",fast_food:"food_truck",otro:"other"}
export function businessKey(raw:string|null|undefined):string {
 const key=(raw??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase().replace(/[^a-z0-9]+/g,"_").replace(/^_|_$/g,"")
 return priorities[key]?key:aliases[key]??"other"
}
export function guideOrder<T extends Guide>(guides:readonly T[],business:string|null|undefined,chapters:readonly string[]=[]):T[] {
 const order=[...new Set([...chapters,...priorities[businessKey(business)]])]
 const score=(c:string)=>{const i=order.indexOf(c);return i<0?order.length:i}
 return [...guides].sort((a,b)=>score(a.chapter)-score(b.chapter))
}
export function guideManual(g:Guide,lang:LanguageCode,index:readonly HelpEntry[]):HelpEntry|undefined {
 const section=g.sections[lang]
 if(!section)return undefined
 return index.find(e=>e.chapterId===g.chapter&&e.section===section)
}
export const legacyHintGuide:Record<string,string>={
 "ingredients-merma":"ingredientes-06","ingredients-panel":"ingredientes-01","inventory-theoretical":"inventario-07","inventory-panel":"inventario-01","menus-first":"menus-03","menus-panel":"menus-01",
 "ficha-first-ingredient":"ficha-02","ficha-price":"ficha-05","ficha-pax":"ficha-10","recipes-saved":"ficha-12","recipes-panel":"ficha-12",
 "orders-receive":"compras-04","orders-panel":"compras-01","sales-cashup":"ventas-04","sales-panel":"ventas-01","invoices-panel":"ventas-05","businesses-panel":"cuenta-03"
}
export const groupFor=(g:Guide):string=>({ficha:"ficha",subrecetas:"ficha",barra:"ficha",compras:"ordenes",reportes:"reportes",invita:"referidos",pdfs:"recetas"} as Record<string,string>)[g.chapter]??g.chapter
