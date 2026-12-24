// Read-only check of staged manual sections. No production or graphics are created.
import assert from "node:assert/strict"
import path from "node:path"
import { withScannerGuidance,scannerGuideScreens } from "../content/scanner-guide.mjs"
const langs=["es","en","da","fr","pt","zh"]
const previous=process.env.NEXT_PUBLIC_SCANNER_RELEASE_READY
delete process.env.NEXT_PUBLIC_SCANNER_RELEASE_READY
for(const lang of langs){
  const {default:manual}=await import(`../content/${lang}.mjs`)
  assert.ok(manual.chapters.length>15)
  assert.equal(withScannerGuidance(manual,lang,{ready:false}),manual)
  for(const filename of Object.values(scannerGuideScreens)){
    assert.equal(manual.chapters.some(c=>c.blocks.some(b=>b[0]==="figure"&&b[1]===filename)),false)
  }
  assert.throws(()=>withScannerGuidance(manual,lang,{ready:true,shotsRoot:path.join(process.cwd(),"scanner-captures-not-yet-verified")}),/Capture verified integrated scanner UI first/)
}
if(previous!==undefined)process.env.NEXT_PUBLIC_SCANNER_RELEASE_READY=previous
console.log("Scanner guide: 6 languages unchanged when off; publication fails without verified screenshot assets.")
