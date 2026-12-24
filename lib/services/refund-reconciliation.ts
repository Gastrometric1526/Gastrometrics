import { getSupabaseAdminClient } from "@/lib/supabase/admin"
import { getStripeClient } from "@/lib/stripe/client"
import type { RefundRow, RefundAction } from "./refunds"
type Ledger = {request_id:string;invoice_id:string;payment_intent_id:string|null;customer_id:string;action:"full"|"partial"|"credit";amount_cents:number;currency:string;created_at:string;confirmed_at:string|null;external_id:string|null}
type Rpc = {rpc(name:string,args:Record<string,unknown>):Promise<{data:unknown,error:unknown}>}
export const refundResolutionEnabled=()=>process.env.VERIFIED_REFUND_RESOLUTION==="true"
async function rpc(name:string,args:Record<string,unknown>) {
  const {data,error}=await (getSupabaseAdminClient() as unknown as Rpc).rpc(name,args)
  if(error) throw error
  return data
}
/** Claim once. List verified matching external objects before any retry. After 23h
 * only read-only reconciliation is allowed because Stripe may expire idempotency keys. */
export async function reconcileRefund(row:RefundRow,action:Exclude<RefundAction,"reject">,amount:number,actor:string,note?:string) {
  const admin=getSupabaseAdminClient()
  const {data:plan,error}=await admin.from("account_plans").select("stripe_customer_id").eq("account_id",row.account_id||"").maybeSingle()
  if(error||!plan?.stripe_customer_id||!row.invoice_id) throw new Error("refund_customer_unverified")
  const stripe=getStripeClient()
  const invoice=await stripe.invoices.retrieve(row.invoice_id)
  const customer=typeof invoice.customer==="string"?invoice.customer:invoice.customer?.id
  if(customer!==plan.stripe_customer_id||invoice.status!=="paid"||invoice.currency!==row.currency||invoice.amount_paid!==row.amount_cents) throw new Error("refund_charge_mismatch")
  if(action!=="credit") {
    const payments=await stripe.invoicePayments.list({invoice:row.invoice_id,status:"paid",limit:100})
    const match=payments.data.some(p=>{const pi=p.payment?.payment_intent;return (typeof pi==="string"?pi:pi?.id)===row.payment_intent_id})
    if(!row.payment_intent_id||!match) throw new Error("refund_payment_mismatch")
  }
  const claim=await rpc("refund_claim_resolution",{p_id:row.id,p_action:action,p_amount:amount,p_customer:customer,p_actor:actor,p_note:note?.slice(0,1000)||null}) as Ledger
  if(!claim||claim.request_id!==row.id||claim.amount_cents!==amount||claim.action!==action||claim.currency!==row.currency) throw new Error("refund_claim_mismatch")
  if(claim.confirmed_at) return claim.external_id!==null
  const canRetry=Date.now()-Date.parse(claim.created_at)<23*3600000
  const key="gm-refund-resolution-"+row.id
  let external:string|undefined
  if(action==="credit") {
    const list=await stripe.customers.listBalanceTransactions(customer,{limit:100})
    const matches=list.data.filter(x=>x.metadata?.refundRequestId===row.id)
    if(matches.length>1) throw new Error("refund_duplicate_external")
    let result=matches[0]
    if(!result) {
      // A manual or legacy credit could already cover this invoice; a matching
      // negative adjustment without this request ID requires assisted review.
      if(!canRetry||list.has_more||list.data.some(x=>x.amount<0 && x.created>=invoice.created && x.metadata?.refundRequestId!==row.id)) return false
      result=await stripe.customers.createBalanceTransaction(customer,{amount:-amount,currency:row.currency,description:"GastroMetrics refund request "+row.id,metadata:{refundRequestId:row.id}},{idempotencyKey:key})
    }
    if(result.amount!==-amount||result.currency!==row.currency||result.metadata?.refundRequestId!==row.id) throw new Error("refund_credit_mismatch")
    external=result.id
  } else {
    const list=await stripe.refunds.list({payment_intent:row.payment_intent_id!,limit:100})
    const matches=list.data.filter(x=>x.metadata?.refundRequestId===row.id)
    if(matches.length>1) throw new Error("refund_duplicate_external")
    let result=matches[0]
    if(!result) {
      // Existing external refunds may have been issued manually. Require assisted
      // review, rather than silently paying again against the same charge.
      if(!canRetry||list.has_more||list.data.length) return false
      result=await stripe.refunds.create({payment_intent:row.payment_intent_id!,amount,metadata:{refundRequestId:row.id}},{idempotencyKey:key})
    }
    if(result.status!=="succeeded") return false
    if(result.amount!==amount||result.currency!==row.currency||result.metadata?.refundRequestId!==row.id) throw new Error("refund_amount_mismatch")
    external=result.id
  }
  return (await rpc("refund_finish_resolution",{p_id:row.id,p_external:external,p_amount:amount,p_currency:row.currency}))===true
}
