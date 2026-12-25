/** Staged documentation. The build remains unchanged until all advertised
 * functionality and real integrated screenshots are approved. Do not generate
 * placeholder illustrations or claim that a mockup is a product screenshot. */
import fs from "node:fs"
import { fileURLToPath } from "node:url"
import path from "node:path"

const copies=JSON.parse(fs.readFileSync(new URL("../../lib/i18n/scanner-release-copy.json",import.meta.url),"utf8"))
export const scannerGuideScreens={
  ingredientes:"scanner-catalog.jpg",
  inventario:"scanner-inventory.jpg",
  compras:"scanner-receiving.jpg",
  ventas:"scanner-sales.jpg",
  salon:"scanner-pos.jpg",
  ocr:"scanner-receipt-review.jpg",
}
export const scannerGuideEnabled=()=>process.env.NEXT_PUBLIC_SCANNER_RELEASE_READY==="true"
export function withScannerGuidance(manual,language,{ready=scannerGuideEnabled(),shotsRoot=fileURLToPath(new URL("../shots",import.meta.url))}={}){
  if(!ready)return manual
  const copy=copies[language]
  if(!copy)throw Error("Scanner guide language unavailable")
  const sections=Object.entries(scannerGuideScreens)
  for(const [,filename] of sections){
    const file=path.join(shotsRoot,language,filename)
    if(!fs.existsSync(file)||fs.statSync(file).size===0)throw Error("Capture verified integrated scanner UI first: "+file)
  }
  return {...manual,chapters:manual.chapters.map(chapter=>{
    const contexts=sections.filter(([context])=>context===chapter.id||(context==="ocr"&&chapter.id==="compras"))
    if(contexts.length===0)return chapter
    return {...chapter,blocks:[...chapter.blocks,...contexts.flatMap(([context,filename])=>{
      const guide=copy.contexts[context]
      return [["h3",guide.title],["p",guide.description],["steps",copy.steps],["info",copy.planGroup,copy.landingNote],["figure",filename,guide.title]]
    })]}
  })}
}
