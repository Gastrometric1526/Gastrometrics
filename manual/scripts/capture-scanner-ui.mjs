/** Run only against the synthetic Supabase created by e2e/local/setup-local.mjs.
 * Outputs private-to-the-CI-run screenshots plus source/fixture metadata. */
import fs from "node:fs"
import path from "node:path"
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { fileURLToPath } from "node:url"
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../..")
const localPath=path.join(root,".env.e2e.local")
const local=(raw)=>{try{const u=new URL(raw);return u.protocol==="http:"&&["127.0.0.1","localhost"].includes(u.hostname)&&!u.username&&!u.password&&!u.hash&&!u.search&&u.pathname==="/"}catch{return false}}
if(!fs.existsSync(localPath))throw Error("Create the disposable local test backend first.")
const env=Object.fromEntries(fs.readFileSync(localPath,"utf8").split(/\r?\n/).filter(l=>l.includes("=")&&!l.startsWith("#")).map(l=>[l.slice(0,l.indexOf("=")),l.slice(l.indexOf("=")+1)]))
if(env.E2E_LOCAL!=="1"||env.E2E_EMAIL!=="e2e@gastrometrics.test"||!local(env.NEXT_PUBLIC_SUPABASE_URL)||!env.E2E_OWNER_ID||!env.SUPABASE_SERVICE_ROLE_KEY||process.env.E2E_BASE_URL)throw Error("Refusing capture outside the authorized disposable local fixture.")
const out=path.join(root,"test-results/manual-scanner-captures")
fs.rmSync(out,{recursive:true,force:true})
const result=spawnSync(process.execPath,["e2e/local/with-env.mjs","npx","playwright","test","--project=local-manual-captures"],{cwd:root,env:{...process.env,GM_CAPTURE_SCANNER_MANUALS:"1"},stdio:"inherit"})
if(result.status!==0)process.exit(result.status??1)
const locales=["es","en","da","fr","pt","zh"]
const required=["scanner-catalog","scanner-inventory","scanner-receiving","scanner-receipt-review","scanner-sales","scanner-pos"]
const manifest=[]
for(const lang of locales){
 const metadata=JSON.parse(fs.readFileSync(path.join(out,"metadata",lang+".json"),"utf8"))
 if(metadata.length!==required.length)throw Error("Incomplete screenshot metadata: "+lang)
 for(const name of required){
   const relative="manual/shots/"+lang+"/"+name+".jpg"
   const actual=metadata.find(x=>x.file===relative)
   if(!actual||actual.locale!==lang||actual.result!=="verified-before-commit"||actual.smokeWidths?.join(",")!=="360,390,1280"||!actual.fixtureId?.startsWith("manual-scan-")||!/^[a-f0-9]{40}$/.test(actual.sourceSha))throw Error("Invalid screenshot metadata: "+relative)
   if(process.env.GITHUB_SHA&&actual.sourceSha!==process.env.GITHUB_SHA)throw Error("Capture revision mismatch")
   const bytes=fs.readFileSync(path.join(out,relative))
   if(bytes.length<10000||bytes[0]!==0xff||bytes[1]!==0xd8||createHash("sha256").update(bytes).digest("hex")!==actual.sha256)throw Error("Invalid or changed JPEG: "+relative)
   manifest.push(actual)
 }
}
if(new Set(manifest.map(x=>x.sourceSha)).size!==1)throw Error("Mixed source revisions")
fs.writeFileSync(path.join(out,"manifest.json"),JSON.stringify({count:manifest.length,sourceSha:manifest[0].sourceSha,syntheticOnly:true,entries:manifest},null,2))
console.log("36 genuine integrated UI screenshots verified; review before adding them to the published manuals.")
