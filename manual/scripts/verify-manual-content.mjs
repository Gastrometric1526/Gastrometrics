/** Local verification of the deployed manual entry paths, without accounts or live services.
 * Run from the repository root after generation: node manual/scripts/verify-manual-content.mjs
 */
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { createRequire } from "node:module"
import { quickScanTitles, quickScanGuidance } from "../content/scanner-guide.mjs"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..")
const require = createRequire(path.join(root,"package.json"))
const ts = require("typescript")
const pdfjs = createRequire(path.join(root,"manual/package.json"))("pdfjs-dist/legacy/build/pdf.js")
const normalize = value => String(value).normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"")
const languages = ["es","en","da","fr","pt","zh"]
function transpile(file,mocks={}){
  const output=ts.transpileModule(fs.readFileSync(path.join(root,file),"utf8"),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}
  }).outputText
  const module={exports:{}}
  const scopedRequire=id=>Object.hasOwn(mocks,id)?mocks[id]:require(id)
  new Function("require","module","exports",output)(scopedRequire,module,module.exports)
  return module.exports
}
const {searchHelp}=transpile("lib/support/core.ts")
let reference, referenceCount
let requestedLanguage="es", authenticated=true
class FakeResponse {
  constructor(body,options={}){this.body=body;this.status=options.status;this.headers=new Headers(options.headers)}
  static json(body,options){return new FakeResponse(JSON.stringify(body),options)}
}
const admin={
  from(){return {
    select(){return this},eq(){return this},maybeSingle(){return Promise.resolve({data:{preferred_language:requestedLanguage}})},
    insert(){return Promise.resolve({error:null})}
  }}
}
const route=transpile("app/api/manual/route.ts",{
  "next/server":{NextResponse:FakeResponse},
  "@/lib/supabase/server":{getSupabaseServerClient:()=>({auth:{getUser:async()=>({data:{user:authenticated?{id:"fixture",email:"fixture@example.invalid"}:null}})}})},
  "@/lib/supabase/admin":{getSupabaseAdminClient:()=>admin},
  "@/lib/services/activity-push-server":{sendActivityPush:async()=>{}}
})
const queries={
 es:["Hoja de conteo impresa","Ficha de servicio imprimible","Exportar reportes con gráficas","Actividad del equipo"],
 en:["Printed count sheet","Printable service card","Export reports with charts","Team activity"],
 da:["Printet optællingsark","Servicekort til udskrift","Eksportér rapporter med diagrammer","Teamaktivitet"],
 fr:["Feuille de comptage imprimée","Fiche de service imprimable","Exporter les rapports avec graphiques","Activité de l’équipe"],
 pt:["Folha de contagem impressa","Ficha de serviço para imprimir","Exportar relatórios com gráficos","Atividade da equipe"],
 zh:["打印盘点表","可打印服务卡","导出带图表的报表","团队活动"]
}
const nextReleaseQueries={
  "es": [
    "Reemplazar un ingrediente",
    "Conteo por menú y hoja con QR",
    "Servicio en vivo",
    "Exportar registros contables",
    "Copia privada sin conexión"
  ],
  "en": [
    "Replace an ingredient",
    "Menu-based counts and QR sheet",
    "Live service",
    "Export accounting records",
    "Private offline copy"
  ],
  "da": [
    "Udskift en ingrediens",
    "Optælling pr. menu og QR-ark",
    "Live-servering",
    "Eksportér regnskabsposter",
    "Privat offlinekopi"
  ],
  "fr": [
    "Remplacer un ingrédient",
    "Comptage par menu et feuille QR",
    "Service en direct",
    "Exporter les écritures comptables",
    "Copie hors ligne privée"
  ],
  "pt": [
    "Substituir um ingrediente",
    "Contagem por menu e folha QR",
    "Serviço ao vivo",
    "Exportar registros contábeis",
    "Cópia privada offline"
  ],
  "zh": [
    "替换食材",
    "按菜单盘点和二维码表格",
    "实时服务",
    "导出会计记录",
    "私密离线副本"
  ]
}
for(const lang of languages) queries[lang].push(...nextReleaseQueries[lang])
const kitchenQueries={
 es:["Escalar: cantidad a preparar","Proveedor del escáner","Tiempos de servicio"],
 en:["Scaling: amount to prepare","Scanner supplier","Service times"],
 da:["Skalér: mængde at tilberede","Leverandør i scanneren","Serveringstider"],
 fr:["Adapter : quantité à préparer","Fournisseur du scanner","Temps de service"],
 pt:["Escalar: quantidade a preparar","Fornecedor do leitor","Tempos de serviço"],
 zh:["缩放：准备数量","扫描器供应商","服务时长"]
}
for(const lang of languages) queries[lang].push(...kitchenQueries[lang])
const expectedChapters=["inventario","menus","reportes","equipo","ingredientes","inventario","salon","ventas","cuenta","ficha","ingredientes","reportes"]
const scannerReady=process.env.NEXT_PUBLIC_SCANNER_RELEASE_READY==="true"
const scannerCopies=JSON.parse(fs.readFileSync(path.join(root,"lib/i18n/scanner-release-copy.json"),"utf8"))
const scannerChapters=["ingredientes","inventario","compras","ventas","salon","ocr"]
process.chdir(root)
for(const lang of languages){
 const {default:content}=await import(`../content/${lang}.mjs`)
 const langQueries=[...queries[lang],...(scannerReady?[...scannerChapters.map(context=>scannerCopies[lang].contexts[context].title),quickScanTitles[lang]]:[])]
 const langExpectedChapters=[...expectedChapters,...(scannerReady?[...scannerChapters.map(context=>context==="ocr"?"compras":context),"ingredientes"]:[])]
 if(scannerReady){
  for(const name of ["catalog","inventory","receiving","receipt-review","sales","pos"]){
   const image=`scanner-${name}.jpg`
   assert.ok(fs.statSync(path.join(root,"manual/shots",lang,image)).size>=40000,`${lang}: missing real scanner capture`)
   assert.ok(fs.statSync(path.join(root,"public/help/shots",lang,image)).size>5000,`${lang}: missing compressed scanner help capture`)
  }
 }
 const shape=content.chapters.map(ch=>[ch.id,!!ch.plan,ch.blocks.map(b=>[b[0],b.slice(1).find(Array.isArray)?.length||0])])
 if(reference) assert.deepEqual(shape,reference); else reference=shape
 const index=JSON.parse(fs.readFileSync(`public/help/manual-${lang}.json`,"utf8"))
 if(referenceCount===undefined)referenceCount=index.length;else assert.equal(index.length,referenceCount)
 assert.ok(index.length>=142)
 for(const [i,query] of langQueries.entries()){
  const entry=index.find(e=>e.chapterId===langExpectedChapters[i]&&e.section===query)
  assert.ok(entry,`${lang}: missing help section ${query}`)
  assert.ok(entry.text.length>100&&entry.text.length<1400,`${lang}: new help section blank/truncated: ${query}`)
  assert.ok(searchHelp(index,query,null,5).some(e=>e.section===query),`${lang} actual searchHelp did not find ${query}`)
 }
 requestedLanguage=lang
 const response=await route.GET()
 const file=fs.readFileSync(`lib/assets/manual-${lang}.pdf`)
 assert.equal(response.status,200)
 assert.equal(response.headers.get("content-type"),"application/pdf")
 assert.equal(response.headers.get("cache-control"),"private, no-store")
 assert.match(response.headers.get("content-disposition"),new RegExp(`manual-gastrometrics-${lang}\\.pdf`))
 assert.deepEqual(response.body,file)
 const pdf=await pdfjs.getDocument({data:new Uint8Array(response.body),disableFontFace:true}).promise
 try{
  const extracted=[]
  for(let page=1;page<=pdf.numPages;page++) extracted.push((await (await pdf.getPage(page)).getTextContent()).items.map(item=>item.str||"").join(" "))
  const body=normalize(extracted.slice(3).join(" "))
  for(const [i,query] of langQueries.entries()){
   const entry=index.find(e=>e.chapterId===langExpectedChapters[i]&&e.section===query)
   assert.ok(body.includes(normalize(query)),`${lang}: PDF body missing section title ${query}`)
   const scannerContext=scannerReady?scannerChapters.find(context=>scannerCopies[lang].contexts[context].title===query):undefined
   if(scannerContext){
    // PDF text extraction may order a shaded info box ahead of list items.
    // Assert all actual semantic text separately, not artificial concatenation.
    const copy=scannerCopies[lang], guide=copy.contexts[scannerContext]
    for(const semanticText of [guide.description,...copy.steps,copy.planGroup,copy.landingNote]){
      assert.ok(body.includes(normalize(semanticText)),`${lang}: PDF body missing scanner text ${semanticText}`)
    }
   }else if(scannerReady && query===quickScanTitles[lang]){
    assert.equal(entry.text,quickScanGuidance[lang],`${lang}: quick scan help text mismatch`)
    assert.ok(body.includes(normalize(quickScanGuidance[lang])),`${lang}: PDF quick scan text missing`)
   }else assert.ok(body.includes(normalize(entry.text).slice(0,60)),`${lang}: PDF body missing updated section ${query}`)
  }
  console.log(lang,`help entries=${index.length}, PDF pages=${pdf.numPages}, actual route bytes=${file.length}`)
 }finally{await pdf.destroy()}
}
requestedLanguage="xx"
assert.deepEqual((await route.GET()).body,fs.readFileSync("lib/assets/manual-es.pdf"))
authenticated=false
assert.equal((await route.GET()).status,401)
console.log("PASS: localized help search; authenticated route language selection/headers; Spanish fallback; anonymous 401 (mocked accounts).")
