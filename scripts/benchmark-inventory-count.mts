/**
 * Run: node --experimental-strip-types scripts/benchmark-inventory-count.mts
 * Synthetic JS serialization/viewport work only; NOT browser INP or production timings.
 */
import { sparseCountEntries, countPage } from "../lib/inventory-count-view.ts"
import { performance } from "node:perf_hooks"
for (const n of [1634, 10000]) {
  const rows = Array.from({length:n}, (_,i) => ({
    id: `product-${i}`, quantity: i % 30 ? i : 0, counted: i < 30, countTouched: i < 30,
    calculatedQuantity: i % 30 ? i : 0, price: 4.5, presentation: "Botella",
  }))
  const ids = new Set(rows.slice(0,30).map(i=>i.id))
  // Previous implementation: whole catalogue -> per-row entries + JSON.
  const baseline = () => JSON.stringify(Object.fromEntries(rows.map(({id,...entry})=>[id,entry])))
  const optimized = () => JSON.stringify(sparseCountEntries(rows,ids))
  const run = (fn:()=>string) => {
    const ms:number[]=[]
    let bytes=0
    for(let i=0;i<60;i++) {
      const t=performance.now(), text=fn()
      if(i>=10) ms.push(performance.now()-t)
      bytes=Buffer.byteLength(text)
    }
    ms.sort((a,b)=>a-b)
    return { bytes, p50_ms:+ms[Math.floor(ms.length*.5)].toFixed(3), p95_ms:+ms[Math.floor(ms.length*.95)].toFixed(3) }
  }
  console.log(JSON.stringify({catalogue:n,edited:ids.size,old:run(baseline),sparse:run(optimized),mountOld:n,mountPage:countPage(rows,0,40).items.length}))
}
