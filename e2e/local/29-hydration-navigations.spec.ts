/** Repeated real authenticated document loads, especially paths with earlier
 * intermittent React #418. In development the full React hydration diff is
 * retained. Never contacts a nonlocal Supabase or external origin. */
import { test, expect, isLocal, localEnv } from "./fixtures"

test.skip(!isLocal() || process.env.GM_HYDRATION_DEV !== "1","Dedicated isolated development hydration diagnostics")
for(const viewport of [{width:1280,height:900},{width:360,height:780}]){
 test("repeat document hydration "+viewport.width+"px",async({page,context,errors},info)=>{
  test.setTimeout(420000)
  const backend=new URL(localEnv().NEXT_PUBLIC_SUPABASE_URL)
  if(backend.protocol!=="http:"||!["localhost","127.0.0.1"].includes(backend.hostname)||process.env.E2E_BASE_URL||process.env.NEXT_PUBLIC_SUPABASE_URL!==localEnv().NEXT_PUBLIC_SUPABASE_URL)throw Error("Diagnostic requires local synthetic Supabase")
  const allowed=new Set(["http://localhost:3100","http://127.0.0.1:3100",backend.origin])
  await context.route("**/*",route=>allowed.has(new URL(route.request().url()).origin)?route.continue():route.abort("blockedbyclient"))
  await page.setViewportSize(viewport)
  const failedRequests:string[]=[]
  page.on("requestfailed",r=>{const u=new URL(r.url());if(allowed.has(u.origin))failedRequests.push(u.pathname+" "+r.failure()?.errorText)})
  try {
  for(let turn=0;turn<6;turn++){
   for(const route of ["/mi-plan","/inventario","/mep","/menu-y-compras"]){
    await page.goto(route,{waitUntil:"networkidle"})
    if(route==="/menu-y-compras")await page.waitForURL(/\/business\/[^/]+\/ordenes-compra/)
    await expect(page.locator('[data-tour="sidebar"]')).toBeAttached({timeout:30000})
    await expect(page.locator("main").first()).toBeVisible()
   }
  }
  expect(errors).toEqual([])
  } finally {
   await info.attach("hydration-diagnostics", {body:JSON.stringify({route:new URL(page.url()).pathname,errors,failedRequests},null,2),contentType:"application/json"})
   if(errors.length||failedRequests.length)console.log("Hydration diagnostic:",JSON.stringify({route:new URL(page.url()).pathname,errors,failedRequests}))
  }
 })
}
