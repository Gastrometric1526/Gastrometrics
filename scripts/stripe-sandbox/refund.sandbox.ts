/** Private, explicit opt-in integration test. Real Stripe test-mode API only; no database network. */
import { createHash, randomUUID } from "node:crypto"
import Stripe from "stripe"
import { describe, expect, it, vi } from "vitest"
import type { RefundRow } from "@/lib/services/refunds"

const isolated = vi.hoisted(() => ({
  stripe: null as Stripe | null,
  customer: "", account: "", ledger: null as Record<string, unknown> | null,
  failFinishOnce: false, claims: 0, finishes: 0,
}))
vi.mock("@/lib/stripe/client", () => ({ getStripeClient: () => {
  if (!isolated.stripe) throw new Error("sandbox client not initialized")
  return isolated.stripe
} }))
vi.mock("@/lib/supabase/admin", () => ({ getSupabaseAdminClient: () => ({
  from: (table: string) => {
    if(table !== "account_plans") throw new Error("unexpected local table")
    return { select: (columns: string) => {
      if(columns !== "stripe_customer_id") throw new Error("unexpected local projection")
      return { eq: (field: string, value: string) => ({ maybeSingle: async () => ({
        data: field === "account_id" && value === isolated.account ? {stripe_customer_id: isolated.customer} : null,
        error: null,
      }) }) }
    } }
  },
  rpc: async (name:string, args:Record<string,unknown>)=>{
    if(name === "refund_claim_resolution") {
      isolated.claims++
      if(args.p_customer !== isolated.customer) return {data:null,error:new Error("local customer mismatch")}
      if (!isolated.ledger) isolated.ledger = {request_id:args.p_id, action:args.p_action, amount_cents:args.p_amount, currency:"usd", created_at:new Date().toISOString(), confirmed_at:null, external_id:null}
      const l=isolated.ledger
      if(l.request_id!==args.p_id || l.action!==args.p_action || l.amount_cents!==args.p_amount) return {data:null,error:new Error("local claim conflict")}
      return {data:{...l},error:null}
    }
    if(name === "refund_finish_resolution") {
      isolated.finishes++
      if(isolated.failFinishOnce){isolated.failFinishOnce=false;return {data:null,error:new Error("synthetic finalization rollback")}}
      const l=isolated.ledger
      if(!l || l.request_id!==args.p_id || l.amount_cents!==args.p_amount || l.currency!==args.p_currency || typeof args.p_external!=="string") return {data:null,error:new Error("local reconciliation mismatch")}
      if(l.confirmed_at && l.external_id!==args.p_external) return {data:false,error:null}
      isolated.ledger={...l,confirmed_at:new Date().toISOString(),external_id:args.p_external}
      return {data:true,error:null}
    }
    throw new Error("unexpected local RPC")
  },
}) }))
import { reconcileRefund } from "@/lib/services/refund-reconciliation"

// No default key or fallback to application's STRIPE_SECRET_KEY, dotenv, Vercel, or Supabase.
// A second independent opt-in attests that the operator verified the isolated sandbox has
// no connected destinations (including organization-level integrations).
function testKey(env:Record<string,string|undefined>):string {
  const key=env.STRIPE_SANDBOX_SECRET_KEY
  if(!key||!/^(sk|rk)_test_[A-Za-z0-9]+$/.test(key)) throw new Error("Sandbox guard refused execution; dedicated test key required")
  return key
}
function validateSecret(env:Record<string,string|undefined>):string {
  if(env.RUN_STRIPE_SANDBOX!=="1"||env.STRIPE_SANDBOX_ISOLATED!=="yes"||env.RUN_STRIPE_SANDBOX_PREFLIGHT==="1") throw new Error("Sandbox guard refused execution; isolation attestation and exclusive run mode required")
  return testKey(env)
}
// One explicit run ID per approval/deployment, reused verbatim on short retries.
// A stale run ID cannot start new writes after Stripe may have expired idempotency keys.
function validateRunId(raw:string|undefined,now=Date.now()):string {
  const match=raw?.match(/^(\d{13})-([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/)
  if(!match||!raw||now-Number(match[1])<0||now-Number(match[1])>=23*3600000) throw new Error("Sandbox guard refused stale or invalid explicit run ID")
  return raw
}
function syntheticUuid(runId:string, purpose:string){
  const h=createHash("sha256").update(`${runId}:${purpose}`).digest("hex")
  return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-8${h.slice(17,20)}-${h.slice(20,32)}`
}
function testMode(value:{livemode:boolean}, step:string) {
  if(value.livemode!==false) throw new Error(`Stripe mode refused at ${step}`)
  return value
}
async function isolatedPreflight(stripe:Stripe){
  // Read only. No endpoint URLs, customer records, or account details logged.
  const balance=await stripe.balance.retrieve()
  testMode(balance,"balance")
  const legacy=await stripe.webhookEndpoints.list({limit:100})
  if(legacy.has_more || legacy.data.some(e=>e.livemode!==false||e.status!=="disabled")) throw new Error("Sandbox guard: legacy event delivery enabled or incomplete")
  const destinations=await stripe.v2.core.eventDestinations.list({limit:100})
  if(destinations.next_page_url!==null || destinations.data.some(e=>e.livemode!==false||e.status!=="disabled")) throw new Error("Sandbox guard: event delivery enabled or incomplete")
}
function objectId(v:{id:string}|string|null|undefined){return typeof v==="string"?v:v?.id}

describe("sandbox guards (no network)",()=>{
  const validated={RUN_STRIPE_SANDBOX:"1",STRIPE_SANDBOX_ISOLATED:"yes"}
  it("rejects live, missing and unrelated keys",()=>{
    for(const key of ["sk_live_synthetic","rk_live_synthetic","pk_test_synthetic",""]){expect(()=>validateSecret({...validated,STRIPE_SANDBOX_SECRET_KEY:key})).toThrow("Sandbox guard")}
    expect(()=>validateSecret({...validated,STRIPE_SECRET_KEY:"sk_test_synthetic"})).toThrow("Sandbox guard")
  })
  it("rejects missing isolation attestation and rejects live response objects",()=>{
    expect(()=>validateSecret({RUN_STRIPE_SANDBOX:"1",STRIPE_SANDBOX_SECRET_KEY:"sk_test_synthetic"})).toThrow("Sandbox guard")
    expect(()=>testMode({livemode:true},"synthetic")).toThrow("Stripe mode refused")
    expect(validateSecret({...validated,STRIPE_SANDBOX_SECRET_KEY:"rk_test_synthetic"})).toBe("rk_test_synthetic")
  })
  it("requires a fresh deterministic run ID and stable synthetic identity",()=>{
    const now=Date.now(), token=`${now}-${randomUUID()}`
    expect(validateRunId(token,now)).toBe(token)
    expect(()=>validateRunId(token,now+23*3600000)).toThrow("Sandbox guard")
    expect(()=>validateRunId(undefined,now)).toThrow("Sandbox guard")
    expect(syntheticUuid(token,"refund")).toBe(syntheticUuid(token,"refund"))
    expect(syntheticUuid(token,"refund")).not.toBe(syntheticUuid(token,"noncash"))
  })
})

// Optional branch-only read-only assessment; no attestation required for listing metadata.
;(process.env.RUN_STRIPE_SANDBOX_PREFLIGHT==="1"?describe:describe.skip)("isolated Stripe Sandbox read-only preflight",()=>{
  it("confirms test mode and both complete disabled event destination lists",async()=>{
    if(process.env.RUN_STRIPE_SANDBOX==="1")throw new Error("Sandbox guard refuses simultaneous modes")
    const stripe=new Stripe(testKey(process.env),{apiVersion:"2026-07-29.dahlia",maxNetworkRetries:1,timeout:20_000})
    try { await isolatedPreflight(stripe) }
    catch (error) {
      const code=error instanceof Stripe.errors.StripeError?`${error.type}/${error.code??"unknown"}`:"isolation_unverified"
      throw new Error(`Sandbox read-only preflight did not verify isolation (${code}). No mutation attempted.`)
    }
  })
})

// This suite never runs implicitly in CI or on developer machines.
const run=process.env.RUN_STRIPE_SANDBOX==="1"
;(run?describe:describe.skip)("isolated, actual Stripe Sandbox: synthetic USD15 payment/refund",()=>{
  it("captures, refunds, recovers from local rollback, replays without another refund, and refuses credit/out-of-band",async()=>{
    const key=validateSecret(process.env)
    const runId=validateRunId(process.env.STRIPE_SANDBOX_RUN_ID)
    const opts=(op:string)=>({idempotencyKey:`gm-sandbox-${runId}-${op}`})
    // Same pinned API version as app. No production service configuration is loaded.
    const stripe=new Stripe(key,{apiVersion:"2026-07-29.dahlia",maxNetworkRetries:1,timeout:20_000})
    isolated.stripe=stripe
    let step="readonly sandbox preflight"
    try {
      await isolatedPreflight(stripe)
      const metadata={gmSandboxRun:runId}
      step="synthetic customer"
      const customer=await stripe.customers.create({name:"Synthetic GastroMetrics sandbox fixture",metadata},opts("customer"))
      testMode(customer,step); isolated.customer=customer.id; isolated.account=syntheticUuid(runId,"account")
      step="test payment method"
      // Built-in Stripe test PaymentMethod. No card numbers or real personal details.
      const method=await stripe.paymentMethods.attach("pm_card_visa",{customer:customer.id},opts("method"))
      testMode(method,step)
      if(objectId(method.customer)!==customer.id) throw new Error("sandbox method customer mismatch")
      const makeInvoice=async(purpose:string)=>{
        const invoice=await stripe.invoices.create({customer:customer.id,collection_method:"charge_automatically",auto_advance:false,default_payment_method:method.id,metadata},opts(`${purpose}-invoice`))
        testMode(invoice,"draft invoice")
        const item=await stripe.invoiceItems.create({customer:customer.id,invoice:invoice.id,amount:1500,currency:"usd",description:"Synthetic test-only invoice",metadata},opts(`${purpose}-item`))
        testMode(item,"invoice item")
        const final=await stripe.invoices.finalizeInvoice(invoice.id,{auto_advance:false},opts(`${purpose}-finalize`))
        testMode(final,"finalized invoice")
        return final
      }
      step="synthetic invoice"
      const invoice=await makeInvoice("cash")
      step="one real test-mode payment"
      const paid=await stripe.invoices.pay(invoice.id,{payment_method:method.id},opts("cash-pay"))
      testMode(paid,step)
      if(paid.status!=="paid"||paid.amount_paid!==1500||paid.currency!=="usd"||objectId(paid.customer)!==customer.id)throw new Error("sandbox invoice not paid as expected")
      const payments=await stripe.invoicePayments.list({invoice:paid.id,status:"paid",limit:100})
      if(payments.has_more||payments.data.length!==1)throw new Error("sandbox invoice payment ambiguous")
      const payment=payments.data[0];testMode(payment,"invoice payment")
      const paymentId=objectId(payment.payment.payment_intent)
      if(!paymentId||payment.amount_paid!==1500)throw new Error("sandbox payment intent missing")
      const intent=await stripe.paymentIntents.retrieve(paymentId);testMode(intent,"payment intent")
      const chargeId=objectId(intent.latest_charge)
      if(!chargeId)throw new Error("sandbox charge missing")
      const captured=await stripe.charges.retrieve(chargeId);testMode(captured,"captured charge")
      if(captured.amount_captured!==1500||![0,1500].includes(captured.amount_refunded))throw new Error("sandbox charge state mismatch")
      const requestId=syntheticUuid(runId,"refund")
      if(captured.amount_refunded!==0){
        const existing=await stripe.refunds.list({payment_intent:paymentId,limit:100})
        if(existing.has_more||existing.data.length!==1||existing.data[0].metadata?.refundRequestId!==requestId||existing.data[0].amount!==1500||existing.data[0].status!=="succeeded")throw new Error("sandbox prior result does not match explicit run")
      }
      const row:RefundRow={id:requestId,account_id:isolated.account,email:null,plan_slug:"home-cook",billing_interval:"month",kind:"guarantee",reason:null,invoice_id:paid.id,payment_intent_id:paymentId,amount_cents:1500,currency:"usd",paid_at:new Date().toISOString(),first_payment:true,eligible:true,refundable_cents:1500,status:"pending",refunded_cents:0,credit_cents:0,stripe_refund_id:null,resolved_at:null,resolved_by:null,note:null,created_at:new Date().toISOString()}
      step="refund followed by forced local finalization rollback"
      isolated.failFinishOnce=true
      // Actual candidate implementation calls actual Stripe SDK. Only DB is mocked.
      await expect(reconcileRefund(row,"full",1500,"synthetic sandbox actor")).rejects.toThrow("synthetic finalization rollback")
      expect(isolated.ledger?.confirmed_at).toBeNull()
      step="read actual refund after rollback"
      const refunds=await stripe.refunds.list({payment_intent:paymentId,limit:100})
      expect(refunds.has_more).toBe(false);expect(refunds.data.length).toBe(1)
      const refund=refunds.data[0]
      expect(refund.status).toBe("succeeded");expect(refund.amount).toBe(1500);expect(refund.currency).toBe("usd");expect(refund.metadata?.refundRequestId===row.id).toBe(true)
      step="reconcile and replay through candidate"
      expect(await reconcileRefund(row,"full",1500,"synthetic sandbox actor")).toBe(true)
      expect(isolated.ledger?.external_id===refund.id).toBe(true)
      expect(await reconcileRefund(row,"full",1500,"synthetic sandbox actor")).toBe(true)
      const confirmed=await stripe.refunds.list({payment_intent:paymentId,limit:100})
      expect(confirmed.has_more).toBe(false);expect(confirmed.data.length).toBe(1);expect(confirmed.data[0].id===refund.id).toBe(true)
      const after=await stripe.charges.retrieve(chargeId);testMode(after,"refunded charge");expect(after.amount_refunded).toBe(1500)
      step="invalid credit after a real refund"
      const claimBefore=isolated.claims
      expect(await reconcileRefund(row,"credit",1500,"synthetic sandbox actor")).toBe(false)
      expect(isolated.claims).toBe(claimBefore)
      step="out-of-band paid invoice, no additional charge"
      const noncash=await makeInvoice("noncash")
      const marked=await stripe.invoices.pay(noncash.id,{paid_out_of_band:true},opts("noncash-mark"))
      testMode(marked,step)
      const noncashRow={...row,id:syntheticUuid(runId,"noncash"),invoice_id:marked.id,payment_intent_id:paymentId}
      await expect(reconcileRefund(noncashRow,"credit",1500,"synthetic sandbox actor")).rejects.toThrow(/refund_(charge|payment)_/)
      expect(isolated.claims).toBe(claimBefore)
      const balance=await stripe.customers.listBalanceTransactions(customer.id,{limit:100})
      expect(balance.has_more).toBe(false);expect(balance.data.some(x=>x.metadata?.refundRequestId===row.id||x.metadata?.refundRequestId===noncashRow.id)).toBe(false)
    } catch (error) {
      // Do not dump provider errors or raw API payloads (they can contain identifiers).
      // Step label is sufficient to guide a controlled rerun with the original fixture.
      const stripeCode=error instanceof Stripe.errors.StripeError?`${error.type}/${error.code??"unknown"}`:"assertion_or_guard"
      throw new Error(`Sandbox validation failed at ${step} (${stripeCode}). Do not enable production refunds.`)
    } finally { isolated.stripe=null }
  })
})
