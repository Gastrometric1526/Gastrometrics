/** Optional branch-only Vercel build-command runner. NEVER use as a normal build command. */
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"
const refused=message=>{console.error(`STRIPE_SANDBOX_REFUSED: ${message}`);process.exit(78)}
if(process.env.VERCEL_ENV!=="preview"||process.env.VERCEL_GIT_COMMIT_REF!=="dot/stripe-sandbox-verification")refused("exact dedicated Preview branch required")
const mode=process.env.GM_SANDBOX_MODE
if(mode!=="preflight"&&mode!=="actual")refused("explicit preflight or actual mode required")
const key=process.env.STRIPE_SECRET_KEY
if(!key||!/^(sk|rk)_test_[A-Za-z0-9]+$/.test(key))refused("no designated test-mode key")
if(mode==="actual"&&(process.env.GM_SANDBOX_ISOLATED!=="yes"||!process.env.GM_SANDBOX_RUN_ID))refused("dedicated sandbox isolation attestation and fresh, fixed run ID required")
const cwd=fileURLToPath(new URL("../..",import.meta.url))
// Never transmit environment as a whole; no production DB, webhook secret, Vercel token,
// or live Stripe configuration. The harness independently validates the injected key.
const env={PATH:process.env.PATH??"",NODE_ENV:"test",CI:"true",STRIPE_SANDBOX_SECRET_KEY:key,
  ...(mode==="preflight"?{RUN_STRIPE_SANDBOX_PREFLIGHT:"1"}:{RUN_STRIPE_SANDBOX:"1",STRIPE_SANDBOX_ISOLATED:"yes",STRIPE_SANDBOX_RUN_ID:process.env.GM_SANDBOX_RUN_ID})}
const result=spawnSync(process.execPath,["node_modules/vitest/vitest.mjs","run","--config","scripts/stripe-sandbox/sandbox.config.mts"],{cwd,env,stdio:"inherit",timeout:240_000})
if(result.status===0)console.log("STRIPE_SANDBOX_CHECK_PASSED_NO_ARTIFACT_DEPLOYED")
else console.error("STRIPE_SANDBOX_CHECK_DID_NOT_PASS_NO_ARTIFACT_DEPLOYED")
// Intentionally never permit Vercel to publish a preview application from this build.
process.exit(78)
