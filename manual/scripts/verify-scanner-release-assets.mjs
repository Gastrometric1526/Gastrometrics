/** Fail the publication build if any reviewed scanner screenshot/manual/help
 * asset is missing or changed. The capture manifest is produced by authenticated
 * CI against synthetic data; creating a release manifest does not replace
 * the required visual review and semantic PDF/search checks. */
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import {fileURLToPath} from "node:url"
import {createHash} from "node:crypto"

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../..")
const locales=["es","en","da","fr","pt","zh"]
const names=["catalog","inventory","receiving","receipt-review","sales","pos"]
const relativeManifest="manual/scanner-release-manifest.json"
const readJSON=filename=>JSON.parse(fs.readFileSync(filename,"utf8"))
const hash=bytes=>createHash("sha256").update(bytes).digest("hex")
const exactPaths=locales.flatMap(lang=>[
 ...names.map(name=>`manual/shots/${lang}/scanner-${name}.jpg`),
 ...names.map(name=>`public/help/shots/${lang}/scanner-${name}.jpg`),
 `lib/assets/manual-${lang}.pdf`,
 `public/help/manual-${lang}.json`
])
const capturePaths=locales.flatMap(lang=>names.map(name=>`manual/shots/${lang}/scanner-${name}.jpg`))
const describeAsset=relative=>{
 const file=path.join(root,relative)
 const bytes=fs.readFileSync(file)
 assert.ok(bytes.length>1000,`Empty or truncated release asset: ${relative}`)
 if(relative.endsWith(".jpg"))assert.ok(bytes[0]===0xff&&bytes[1]===0xd8,`Not a JPEG: ${relative}`)
 if(relative.endsWith(".pdf"))assert.equal(bytes.subarray(0,5).toString(),"%PDF-",`Not a PDF: ${relative}`)
 if(relative.endsWith(".json")){
  const entries=JSON.parse(bytes.toString())
  const lang=relative.match(/manual-([a-z]+)\.json$/)?.[1]
  assert.ok(Array.isArray(entries)&&entries.length>=148,`Missing final help sections: ${relative}`)
  const guide=readJSON(path.join(root,"lib/i18n/scanner-release-copy.json"))[lang]
  for(const key of ["ingredientes","inventario","compras","ventas","salon","ocr"]){
   assert.ok(entries.some(e=>e.section===guide.contexts[key].title&&e.text.length>100),`Missing localized scanner help: ${lang}/${key}`)
  }
 }
 return {path:relative,bytes:bytes.length,sha256:hash(bytes)}
}
function verifyCaptures(capture){
 assert.equal(capture.syntheticOnly,true)
 assert.equal(capture.count,36)
 assert.match(capture.sourceSha,/^[0-9a-f]{40}$/)
 assert.deepEqual(capture.entries.map(e=>e.file).sort(),[...capturePaths].sort())
 for(const c of capture.entries){
  assert.equal(c.sourceSha,capture.sourceSha)
  assert.equal(c.locale,c.file.split("/")[2])
  assert.equal(c.result,"verified-before-commit")
  assert.equal(c.smokeWidths.join(","),"360,390,1280")
  assert.ok(c.fixtureId.startsWith("manual-scan-"))
  assert.equal(describeAsset(c.file).sha256,c.sha256,`Capture bytes differ: ${c.file}`)
 }
}
if(process.argv[2]==="--create"){
 const [file,run,digest]=process.argv.slice(3)
 assert.ok(file&&/^\d+$/.test(run)&&/^sha256:[a-f0-9]{64}$/.test(digest),"Usage: --create <reviewed CI capture manifest> <workflow run ID> <artifact digest>")
 const capture=readJSON(file)
 verifyCaptures(capture)
 const manifest={schemaVersion:1,captureWorkflowRun:run,captureArtifactDigest:digest,capture,assets:exactPaths.map(describeAsset)}
 fs.writeFileSync(path.join(root,relativeManifest),JSON.stringify(manifest,null,2)+"\n")
}
const manifest=readJSON(path.join(root,relativeManifest))
assert.equal(manifest.schemaVersion,1)
assert.match(manifest.captureWorkflowRun,/^\d+$/)
assert.match(manifest.captureArtifactDigest,/^sha256:[a-f0-9]{64}$/)
verifyCaptures(manifest.capture)
assert.deepEqual(manifest.assets,exactPaths.map(describeAsset),"A published asset was changed after review")
console.log(`Verified ${manifest.assets.length} scanner release assets, including 36 real captures from CI ${manifest.captureWorkflowRun}.`)
