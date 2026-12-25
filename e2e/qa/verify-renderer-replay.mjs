/** Reproduce the actual host-cursor replay regression against the exact React
 * renderer compiled into Next, not just the separately installed React package.
 * Synthetic HTML only; this does not start GastroMetrics or access Supabase. */
import assert from "node:assert/strict"
import { createRequire } from "node:module"
import fs from "node:fs/promises"
import http from "node:http"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../..")
const require=createRequire(path.join(root,"package.json"))
const { chromium }=require("playwright")
const frameworkWebpack=require("next/dist/compiled/webpack/webpack")
frameworkWebpack.init?.()
const compiled=path.join(root,"node_modules/next/dist/compiled")
const temp=await fs.mkdtemp(path.join(os.tmpdir(),"gm-renderer-replay-"))
const entry=path.join(temp,"entry.js")
const html='<!doctype html><html><body><div id="qa-root"><div><p>before</p><div id="qa-target"><section id="qa-child">stable</section></div><p>after</p></div></div><script src="/bundle.js"></script></body></html>'
const fixture=`
const R=require('react'), D=require('react-dom/client'), h=R.createElement;
window.qa={version:R.version,errors:[],finished:false};
const target=document.getElementById('qa-target'), child=document.getElementById('qa-child');
const deferred={status:'pending',value:null,callbacks:[],then(resolve){
  if(this.status==='fulfilled')resolve(this.value);else this.callbacks.push(resolve)
}};
const lazy=R.lazy(()=>{queueMicrotask(()=>{
  deferred.status='fulfilled';deferred.value={default:h('section',{id:'qa-child'},'stable')};
  for(const resolve of deferred.callbacks)resolve(deferred.value)
});return deferred});
function Done(){R.useEffect(()=>{
  window.qa.finished=true;
  window.qa.same=target===document.getElementById('qa-target')&&child===document.getElementById('qa-child')
},[]);return h('p',null,'after')}
const tree=h('div',null,h('p',null,'before'),h('div',{id:'qa-target'},lazy),h(Done));
R.startTransition(()=>D.hydrateRoot(document.getElementById('qa-root'),tree,{onRecoverableError(error){window.qa.errors.push(error.message)}}));`
let server,browser
try{
  await fs.writeFile(entry,fixture)
  const alias=Object.fromEntries(["react","react-dom","scheduler"].map(name=>[name,path.join(compiled,name)]))
  const compiler=frameworkWebpack.webpack({mode:"production",context:root,entry,output:{path:temp,filename:"bundle.js"},resolve:{alias},optimization:{minimize:false}})
  await new Promise((resolve,reject)=>compiler.run((error,stats)=>compiler.close(closeError=>{
    if(error||closeError||stats?.hasErrors())reject(error||closeError||new Error(stats.toString({all:false,errors:true})))
    else resolve()
  })))
  const bundle=await fs.readFile(path.join(temp,"bundle.js"))
  server=http.createServer((request,response)=>{
    if(request.url==="/bundle.js"){response.writeHead(200,{"Content-Type":"application/javascript"});response.end(bundle)}
    else if(request.url==="/"){response.writeHead(200,{"Content-Type":"text/html"});response.end(html)}
    else {response.writeHead(404);response.end()}
  })
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve))
  const origin=`http://127.0.0.1:${server.address().port}`
  browser=await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:["--no-sandbox","--disable-dev-shm-usage"]}:{})
  const context=await browser.newContext({serviceWorkers:"block"})
  await context.route("**/*",route=>new URL(route.request().url()).origin===origin?route.continue():route.abort("blockedbyclient"))
  const page=await context.newPage(),outcomes=[]
  for(let i=0;i<20;i++){
    await page.goto(origin)
    await page.waitForFunction(()=>window.qa?.finished,undefined,{timeout:10000})
    outcomes.push(await page.evaluate(()=>window.qa))
  }
  const errors=outcomes.filter(o=>o.errors.length),replaced=outcomes.filter(o=>!o.same)
  console.log(JSON.stringify({version:outcomes[0]?.version,loads:outcomes.length,errors:errors.length,replaced:replaced.length}))
  assert.deepEqual(errors,[],"React reported hydration error in host replay")
  assert.deepEqual(replaced,[],"React replaced the original synthetic server DOM")
  await context.close()
}finally{
  await browser?.close()
  if(server)await new Promise(resolve=>server.close(resolve))
  await fs.rm(temp,{recursive:true,force:true})
}
