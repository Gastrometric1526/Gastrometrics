/**
 * Reproducible synthetic comparison against the approved pre-optimization PR #5.
 * Runs only locally; no API, database or production data. Usage:
 *   node scripts/benchmark-catalog.mjs [baseline git ref]
 * The baseline ref must exist locally (71dcf14 is the approved pre-change SHA).
 */
import { execFileSync, spawnSync } from "node:child_process"
import { mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs"
import { join, resolve } from "node:path"
const base=process.argv[2] || "71dcf14d146166d21f1a3d79554772b99c6052bc"
const dir=join("lib","catalog-bench-tmp-"+process.pid)
mkdirSync(dir)
try {
  for (const file of ["diet","allergens","allergen-suggest"]) {
    let source=execFileSync("git",["show",base+":lib/"+file+".ts"],{encoding:"utf8"})
    if(file==="diet")source=source.replace('"@/lib/allergens"','"./allergens"')
    writeFileSync(join(dir,file+".ts"),source)
  }
  writeFileSync(join(dir,"comparison.test.ts"),`
import { expect, it } from "vitest"
import { performance } from "node:perf_hooks"
import { appendFileSync } from "node:fs"
import { dishLabels as oldLabels } from "./diet"
import { pendingSuggestions as oldSuggestions } from "./allergen-suggest"
import { createDishLabelResolver } from "../diet"
import { pendingSuggestions } from "../allergen-suggest"
import { priceTrends90d, type PriceTrendEntry } from "../ingredient-price-trends"
import type { Recipe } from "@/types/recipe"
import type { Ingredient } from "@/types/ingredient"

function timed<T>(run:()=>T) {
  const start=performance.now(), result=run()
  return {ms:performance.now()-start,result}
}
function median(ns:number[]) {return [...ns].sort((a,b)=>a-b)[Math.floor(ns.length/2)]}
function baselineTrend(history:PriceTrendEntry[],id:string,now:number) {
  const recent=history.filter(e=>e.ingredientId===id&&new Date(e.timestamp).getTime()>=now-90*86400000)
  if(!recent.length||recent[0].oldPrice<=0)return null
  return {pct:((recent.at(-1)!.newPrice-recent[0].oldPrice)/recent[0].oldPrice)*100,count:recent.length}
}
for(const size of [1634,10000])it("synthetic catalog "+size,()=>{
  const names=["Harina de trigo","Pechuga de pollo","Queso","Leche de coco","Caldo de res","Salsa de soya","Ajo","鱼露","beurre","rejer"]
  const categories=["HARINA","AVES","LÁCTEOS Y DERIVADOS","OTROS","RES","SECOS Y ABARROTES","VEGETAL","PESCADO","LÁCTEOS Y DERIVADOS","MARISCOS"]
  const ingredients=Array.from({length:size},(_,i)=>({id:"ing"+i,name:names[i%10]+" "+i,category:categories[i%10],allergens:i%10===0?["gluten"]:i%10===2?["milk"]:[]} as Ingredient))
  const recipes=Array.from({length:1000},(_,i)=>({id:"r"+i,name:"Recipe "+i,ingredients:Array.from({length:8},(_,j)=>({ingredientId:"ing"+((i*13+j*31)%size)})),dietClaims:{vegan:i%4===0,glutenFree:i%7===0}} as Recipe))
  for(let i=0;i<10;i++){ingredients[i].recipeId="r"+i;recipes[i].ingredients.push({ingredientId:"ing"+((i+1)%10)} as never)}
  const old=()=>recipes.map(r=>oldLabels(r,ingredients,recipes))
  const next=()=>{const resolve=createDishLabelResolver(ingredients,recipes);return recipes.map(resolve)}
  expect(next()).toEqual(old())
  const oldTimes=[],newTimes=[]
  for(let i=0;i<3;i++){oldTimes.push(timed(old).ms);newTimes.push(timed(next).ms)}
  const oldS=()=>ingredients.map(oldSuggestions), newS=()=>ingredients.map(pendingSuggestions)
  expect(newS()).toEqual(oldS())
  const oldST=[],newST=[]
  for(let i=0;i<3;i++){oldST.push(timed(oldS).ms);newST.push(timed(newS).ms)}
  const now=Date.parse("2026-12-24T12:00:00Z")
  const history=Array.from({length:size*3},(_,i)=>({ingredientId:"ing"+(i%size),timestamp:new Date(now-(3-Math.floor(i/size))*86400000).toISOString(),oldPrice:i+1,newPrice:i+2}))
  const oldT=()=>ingredients.map(i=>baselineTrend(history,i.id,now))
  const newT=()=>{const idx=priceTrends90d(history,now);return ingredients.map(i=>idx.get(i.id)??null)}
  expect(newT()).toEqual(oldT())
  const oldPrice=[],newPrice=[]
  for(let i=0;i<3;i++){oldPrice.push(timed(oldT).ms);newPrice.push(timed(newT).ms)}
  appendFileSync(process.env.GM_CATALOG_BENCH_OUT!,JSON.stringify({ingredients:size,recipes:1000,history:history.length,medianMs:{labelsBefore:median(oldTimes),labelsAfter:median(newTimes),suggestionsBefore:median(oldST),suggestionsAfter:median(newST),trendBefore:median(oldPrice),trendAfter:median(newPrice)}})+"\\n")
},120000)
`)
  const measurements=resolve(dir,"timings.ndjson")
  const result=spawnSync("node_modules/.bin/vitest",["run",join(dir,"comparison.test.ts")],{stdio:"inherit",env:{...process.env,GM_CATALOG_BENCH_OUT:measurements}})
  if (existsSync(measurements)) console.log(readFileSync(measurements,"utf8"))
  process.exitCode=result.status ?? 1
} finally {rmSync(dir,{recursive:true,force:true})}
