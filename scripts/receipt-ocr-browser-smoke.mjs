/** Synthetic real-browser OCR integration. No accounts, external OCR, or production data.
 * Prerequisites: npm install; (cd manual && npm install); CHROME_PATH accessible Chrome.
 * Run: CHROME_PATH=/path/to/chrome node scripts/receipt-ocr-browser-smoke.mjs
 */
import { spawn,execFileSync } from "node:child_process"
import { mkdir,writeFile,rm } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath,pathToFileURL } from "node:url"
import assert from "node:assert/strict"
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..")
const port=Number(process.env.RECEIPT_SMOKE_PORT||4187),origin=`http://127.0.0.1:${port}`
const chrome=process.env.CHROME_PATH
if(!chrome)throw new Error("Provide CHROME_PATH")
const {default:puppeteer}=await import(pathToFileURL(path.join(root,"manual/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js")).href)
const tmpName=`.receipt-ocr-smoke-${process.pid}`,tmp=path.join(root,tmpName)
let vite,browser
try{
 execFileSync(process.execPath,[path.join(root,"scripts/copy-ocr-assets.mjs")],{cwd:root,stdio:"inherit"})
 await mkdir(tmp)
 await writeFile(path.join(tmp,"index.html"),'<!doctype html><meta charset="utf-8"><title>Synthetic receipt OCR smoke</title><script type="module" src="/scripts/fixtures/receipt-ocr-smoke.ts"></script>')
 await writeFile(path.join(tmp,"vite.config.mjs"),`export default {resolve:{alias:{"@":${JSON.stringify(root)}}},server:{host:"127.0.0.1",port:${port},strictPort:true},optimizeDeps:{exclude:["pdfjs-dist"]}}`)
 vite=spawn(process.execPath,[path.join(root,"node_modules/vite/bin/vite.js"),"--config",path.join(tmp,"vite.config.mjs")],{cwd:root,stdio:"inherit"})
 const url=`${origin}/${tmpName}/index.html`
 let ready=false
 for(let i=0;i<80;i++){
  if(vite.exitCode!==null)throw new Error("Vite failed")
  try{if((await fetch(url)).ok){ready=true;break}}catch{}
  await new Promise(r=>setTimeout(r,250))
 }
 assert.ok(ready,"local fixture server")
 browser=await puppeteer.launch({executablePath:chrome,headless:"new",timeout:20000})
 const page=await browser.newPage()
 const external=[]
 await page.setRequestInterception(true)
 page.on("request",r=>{if(r.url().startsWith(origin+"/")||r.url().startsWith("blob:")||r.url().startsWith("data:"))r.continue();else{external.push(r.url().split("?")[0]);r.abort()}})
 page.on("pageerror",e=>console.error("Synthetic page error:",e.message))
 await page.goto(url,{waitUntil:"networkidle0",timeout:30000})
 await page.waitForFunction(()=>typeof window.runReceiptSmoke==="function",{timeout:30000})
 const pdf=await page.evaluate(()=>window.runReceiptSmoke())
 const long=await page.evaluate(()=>window.runLongSmoke())
 assert.deepEqual(pdf.pages.map(p=>p.source),["pdf-text","ocr","ocr"])
 assert.equal(pdf.pages[2].layer,"SYNTHETIC DIGITAL HEADER WITH SCANNED ITEMS")
 const expected=[["BROWN RICE 2KG",2,3,6],["OIL",2,5,10],["SALT",1,3,3],["FLOUR",1,8,8],["SUGAR",2,2,4],["BEANS",1,7,7],["HERBS",1,1,1],["MILK",1,4,4],["CHEESE",2,6,12],["BREAD",3,2,6],["BUTTER",1,5,5],["CREAM",1,4,4]]
 assert.deepEqual(pdf.lines,expected,"every named PDF item maps to its own qty, unit price, total")
 assert.equal(long.sections.length,2)
 const expectedLong=[["FIRST RICE",1,2,2],...Array.from({length:33},(_,i)=>[`PRODUCT ${String(i+2).padStart(2,"0")}`,1,1,1]),["LAST OIL",2,5,10]]
 const found=new Map(long.lines.map(l=>[l[0],l]))
 assert.deepEqual(expectedLong.map(l=>found.get(l[0])),expectedLong,"every unique named long receipt row read")
 assert.equal(long.overlaps,1)
 assert.equal(long.lines.length,38,"overlapping 3 rows remain for human review")
 for(const scan of [pdf,long]){
  assert.equal(scan.done.fraction,1)
  assert.ok(scan.events.every((p,i)=>!i||p>=scan.events[i-1]))
 }
 assert.deepEqual(external,[])
 console.log(JSON.stringify({pdfPages:pdf.pages.length,pdfRows:pdf.lines.length,longSections:long.sections.length,longUnique:found.size,longRows:long.lines.length,overlapCandidates:long.overlaps,externalRequests:external.length},null,2))
 console.log("PASS actual Chromium local mixed PDF + long receipt photo")
}finally{
 if(browser)await browser.close().catch(()=>{})
 if(vite)vite.kill("SIGTERM")
 await rm(tmp,{recursive:true,force:true})
}
