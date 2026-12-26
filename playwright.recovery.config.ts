/** Opt-in destructive-workflow proof. Never use an existing server or a remote backend. */
import fs from "node:fs"
import path from "node:path"
import { defineConfig, devices } from "@playwright/test"

const localFile = path.join(__dirname, ".env.e2e.local")
const local = fs.existsSync(localFile) ? Object.fromEntries(fs.readFileSync(localFile,"utf8").split(/\r?\n/).filter(x=>x.includes("=")&&!x.startsWith("#")).map(x=>[x.slice(0,x.indexOf("=")),x.slice(x.indexOf("=")+1)])) : {}
if(process.env.GM_RECOVERY_ENABLE_TEST!=="1" || process.env.VERIFIED_WORKSPACE_RECOVERY!=="true" ||
   process.env.VERIFIED_ADMIN_WORKSPACE_RESTORE!=="true" || process.env.E2E_BASE_URL ||
   local.E2E_LOCAL!=="1" || local.E2E_EMAIL!=="e2e@gastrometrics.test" ||
   !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(local.NEXT_PUBLIC_SUPABASE_URL||"") ||
   process.env.NEXT_PUBLIC_SUPABASE_URL!==local.NEXT_PUBLIC_SUPABASE_URL ||
   process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!==local.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
   process.env.SUPABASE_SERVICE_ROLE_KEY!==local.SUPABASE_SERVICE_ROLE_KEY ||
   process.env.ADMIN_PASSCODE!=="synthetic-interaction-audit-only-2026" || process.env.RESEND_API_KEY || process.env.STRIPE_SECRET_KEY)
  throw new Error("Enabled recovery E2E requires explicit opt-in, both gates and disposable local Supabase with outbound services disabled")
const port=3117
export default defineConfig({
  testDir:"./e2e/local",testMatch:/35-settings-support-recovery\.spec\.ts$/,
  timeout:180_000,expect:{timeout:20_000},fullyParallel:false,workers:1,retries:0,
  forbidOnly:true,reporter:"list",
  use:{...devices["Desktop Chrome"],viewport:{width:1280,height:900},locale:"es-HN",baseURL:`http://localhost:${port}`,serviceWorkers:"block"},
  webServer:{
    command:`node e2e/local/with-env.mjs npx next start -p ${port}`,
    url:`http://localhost:${port}`,reuseExistingServer:false,timeout:120_000,
    env:{GM_RECOVERY_ENABLE_TEST:"1",VERIFIED_WORKSPACE_RECOVERY:"true",VERIFIED_ADMIN_WORKSPACE_RESTORE:"true",RESEND_API_KEY:"",STRIPE_SECRET_KEY:""},
  },
})
