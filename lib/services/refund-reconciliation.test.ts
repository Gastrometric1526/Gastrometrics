import { beforeEach, describe, expect, it, vi } from "vitest"
import { reconcileRefund } from "./refund-reconciliation"
import type { RefundRow } from "./refunds"
const m=vi.hoisted(()=>({rpc:vi.fn(),retrieve:vi.fn(),invoicePayments:vi.fn(),intent:vi.fn(),charge:vi.fn(),list:vi.fn(),create:vi.fn(),creditList:vi.fn(),credit:vi.fn()}))
vi.mock("@/lib/supabase/admin",()=>({getSupabaseAdminClient:()=>({from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{stripe_customer_id:"cus_test"},error:null})})})}),rpc:m.rpc})}))
vi.mock("@/lib/stripe/client",()=>({getStripeClient:()=>({invoices:{retrieve:m.retrieve},invoicePayments:{list:m.invoicePayments},paymentIntents:{retrieve:m.intent},charges:{retrieve:m.charge},refunds:{list:m.list,create:m.create},customers:{listBalanceTransactions:m.creditList,createBalanceTransaction:m.credit}})}))
const row={id:"synthetic",account_id:"owner",invoice_id:"in_test",payment_intent_id:"pi_test",amount_cents:1500,currency:"usd"} as RefundRow
const claim=()=>({request_id:row.id,action:"full",amount_cents:1500,currency:"usd",created_at:new Date().toISOString(),confirmed_at:null})
const invoice={id:"in_test",customer:"cus_test",status:"paid",currency:"usd",total:1500,amount_paid:1500,created:100,livemode:false}
const payment={id:"inpay_test",invoice:"in_test",status:"paid",currency:"usd",amount_paid:1500,livemode:false,payment:{type:"payment_intent",payment_intent:"pi_test"}}
const intent={id:"pi_test",status:"succeeded",amount_received:1500,currency:"usd",customer:"cus_test",livemode:false,latest_charge:"ch_test"}
const charge={id:"ch_test",payment_intent:"pi_test",customer:"cus_test",status:"succeeded",paid:true,captured:true,disputed:false,amount_captured:1500,currency:"usd",livemode:false,amount_refunded:0}
const refund={id:"re_test",payment_intent:"pi_test",charge:"ch_test",status:"succeeded",amount:1500,currency:"usd",metadata:{refundRequestId:row.id}}
beforeEach(()=>{
  vi.resetAllMocks()
  m.retrieve.mockResolvedValue(invoice)
  m.invoicePayments.mockResolvedValue({data:[payment],has_more:false})
  m.intent.mockResolvedValue(intent)
  m.charge.mockResolvedValue(charge)
  m.creditList.mockResolvedValue({data:[],has_more:false})
  m.rpc.mockImplementation(async(name)=>({error:null,data:name==="refund_claim_resolution"?claim():true}))
  m.list.mockResolvedValue({data:[],has_more:false})
  m.create.mockResolvedValue(refund)
})
describe("Stripe reconciliation, synthetic mocks only",()=>{
  it("claims before mutation, uses fixed idempotency key and confirms only matching success",async()=>{
    expect(await reconcileRefund(row,"full",1500,"owner")).toBe(true)
    expect(m.rpc.mock.invocationCallOrder[0]).toBeLessThan(m.create.mock.invocationCallOrder[0])
    expect(m.create).toHaveBeenCalledWith(expect.objectContaining({amount:1500}),{idempotencyKey:"gm-refund-resolution-synthetic"})
    expect(m.rpc).toHaveBeenLastCalledWith("refund_finish_resolution",expect.objectContaining({p_external:"re_test",p_amount:1500}))
  })
  it("reconciles an already successful response without paying twice",async()=>{
    m.list.mockResolvedValue({data:[refund],has_more:false})
    expect(await reconcileRefund(row,"full",1500,"owner")).toBe(true)
    expect(m.create).not.toHaveBeenCalled()
  })
  it("does not finalize pending or mismatching Stripe result",async()=>{
    m.list.mockResolvedValue({data:[{...refund,status:"pending"}],has_more:false})
    expect(await reconcileRefund(row,"full",1500,"owner")).toBe(false)
    expect(m.rpc).toHaveBeenCalledTimes(1)
    m.list.mockResolvedValue({data:[{...refund,amount:50}],has_more:false})
    await expect(reconcileRefund(row,"full",1500,"owner")).rejects.toThrow("refund_amount_mismatch")
  })
  it("refuses ambiguous prior manual refunds or expired claim without money movement",async()=>{
    m.list.mockResolvedValue({data:[{...refund,metadata:{}}],has_more:false})
    expect(await reconcileRefund(row,"full",1500,"owner")).toBe(false)
    m.list.mockResolvedValue({data:[],has_more:false})
    m.rpc.mockResolvedValue({data:{...claim(),created_at:"2000-01-01T00:00:00Z"},error:null})
    expect(await reconcileRefund(row,"full",1500,"owner")).toBe(false)
    expect(m.create).not.toHaveBeenCalled()
  })
  it("never moves money if invoice ownership or claim fails",async()=>{
    m.retrieve.mockResolvedValue({customer:"other",status:"paid",currency:"usd",amount_paid:1500})
    await expect(reconcileRefund(row,"full",1500,"owner")).rejects.toThrow("refund_charge_mismatch")
    expect(m.create).not.toHaveBeenCalled()
    expect(m.rpc).not.toHaveBeenCalled()
  })
})

it("reconciles an existing verified credit without creating a second credit",async()=>{
  m.rpc.mockImplementation(async(name)=>({error:null,data:name==="refund_claim_resolution"?{...claim(),action:"credit",amount_cents:500}:true}))
  m.creditList.mockResolvedValue({data:[{id:"cbtxn_test",customer:"cus_test",livemode:false,amount:-500,currency:"usd",metadata:{refundRequestId:row.id}}],has_more:false})
  expect(await reconcileRefund(row,"credit",500,"owner")).toBe(true)
  expect(m.credit).not.toHaveBeenCalled()
  expect(m.rpc).toHaveBeenLastCalledWith("refund_finish_resolution",expect.objectContaining({p_external:"cbtxn_test",p_amount:500}))
})

it("uses the same immutable ledger key for a new credit and checks response",async()=>{
  m.rpc.mockImplementation(async(name)=>({error:null,data:name==="refund_claim_resolution"?{...claim(),action:"credit",amount_cents:500}:true}))
  m.creditList.mockResolvedValue({data:[],has_more:false})
  m.credit.mockResolvedValue({id:"cbtxn_test",customer:"cus_test",livemode:false,amount:-500,currency:"usd",metadata:{refundRequestId:row.id}})
  expect(await reconcileRefund(row,"credit",500,"owner")).toBe(true)
  expect(m.credit).toHaveBeenCalledWith("cus_test",expect.objectContaining({amount:-500}),{idempotencyKey:"gm-refund-resolution-synthetic"})
})

it("a recent untagged negative balance adjustment requires assisted review, not another credit",async()=>{
  m.retrieve.mockResolvedValue(invoice)
  m.rpc.mockImplementation(async(name)=>({error:null,data:name==="refund_claim_resolution"?{...claim(),action:"credit",amount_cents:500}:true}))
  m.creditList.mockResolvedValue({data:[{id:"legacy",amount:-500,currency:"usd",created:101,metadata:{}}],has_more:false})
  expect(await reconcileRefund(row,"credit",500,"owner")).toBe(false)
  expect(m.credit).not.toHaveBeenCalled()
})


describe("only verified captured single-invoice payment may be refunded or credited",()=>{
  const noMutation=()=>{expect(m.create).not.toHaveBeenCalled();expect(m.credit).not.toHaveBeenCalled();expect(m.rpc).not.toHaveBeenCalled()}
  it.each(["full","credit"] as const)("rejects balance-funded invoice before claiming %s",async action=>{
    m.invoicePayments.mockResolvedValue({data:[],has_more:false})
    await expect(reconcileRefund(row,action,1500,"owner")).rejects.toThrow("refund_payment_ambiguous")
    noMutation()
  })
  it.each(["full","credit"] as const)("rejects split or partially funded invoice before claiming %s",async action=>{
    m.invoicePayments.mockResolvedValue({data:[{...payment,amount_paid:750}],has_more:false})
    await expect(reconcileRefund(row,action,1500,"owner")).rejects.toThrow("refund_payment_mismatch")
    noMutation()
  })
  it("rejects intent allocated to multiple invoices",async()=>{
    m.invoicePayments.mockResolvedValueOnce({data:[payment],has_more:false}).mockResolvedValueOnce({data:[payment,{...payment,id:"inpay_other",invoice:"in_other"}],has_more:false})
    await expect(reconcileRefund(row,"full",1500,"owner")).rejects.toThrow("refund_payment_shared")
    noMutation()
  })
  it.each([{customer:"wrong"},{currency:"eur"},{livemode:true},{amount_received:1400},{status:"processing"}])("rejects inconsistent payment intent %j",async patch=>{
    m.intent.mockResolvedValue({...intent,...patch})
    await expect(reconcileRefund(row,"credit",1500,"owner")).rejects.toThrow("refund_intent_mismatch")
    noMutation()
  })
  it.each([{disputed:true},{captured:false},{amount_captured:1400},{customer:"wrong"},{livemode:true}])("rejects inconsistent charge %j",async patch=>{
    m.charge.mockResolvedValue({...charge,...patch})
    await expect(reconcileRefund(row,"full",1500,"owner")).rejects.toThrow("refund_capture_mismatch")
    noMutation()
  })
  it("refuses existing manual refund before creating a credit",async()=>{
    m.list.mockResolvedValue({data:[{...refund,metadata:{}}],has_more:false})
    expect(await reconcileRefund(row,"credit",1500,"owner")).toBe(false)
    noMutation()
  })
  it("no new money mutation if Stripe refund balance is unavailable",async()=>{
    m.charge.mockResolvedValue({...charge,amount_refunded:1})
    expect(await reconcileRefund(row,"full",1500,"owner")).toBe(false)
    noMutation()
  })
  it("does not reconcile incomplete refund history",async()=>{
    m.list.mockResolvedValue({data:[],has_more:true})
    await expect(reconcileRefund(row,"full",1500,"owner")).rejects.toThrow("refund_history_incomplete")
    noMutation()
  })
})

it("refuses cash refund when a credit may already cover invoice",async()=>{
  m.creditList.mockResolvedValue({data:[{id:"cbtxn_manual",amount:-1500,currency:"usd",created:101,metadata:{}}],has_more:false})
  expect(await reconcileRefund(row,"full",1500,"owner")).toBe(false)
  expect(m.rpc).not.toHaveBeenCalled()
  expect(m.create).not.toHaveBeenCalled()
})

it("reconciles an uncertain provider response without creating another refund",async()=>{
  m.create.mockRejectedValueOnce(new Error("synthetic ambiguous network response"))
  await expect(reconcileRefund(row,"full",1500,"owner")).rejects.toThrow("synthetic ambiguous network response")
  expect(m.rpc).toHaveBeenCalledTimes(1)
  // The provider succeeded despite transport failure. The same claimed payment is now visible.
  m.charge.mockResolvedValue({...charge,amount_refunded:1500})
  m.list.mockResolvedValue({data:[refund],has_more:false})
  expect(await reconcileRefund(row,"full",1500,"owner")).toBe(true)
  expect(m.create).toHaveBeenCalledTimes(1)
  expect(m.rpc).toHaveBeenLastCalledWith("refund_finish_resolution",expect.objectContaining({p_external:"re_test"}))
})

it("retries database finalization after a rollback without another provider mutation",async()=>{
  m.rpc.mockImplementation(async name=>name==="refund_claim_resolution"?{data:claim(),error:null}:{data:null,error:new Error("synthetic transaction rolled back")})
  await expect(reconcileRefund(row,"full",1500,"owner")).rejects.toThrow("synthetic transaction rolled back")
  m.rpc.mockImplementation(async name=>({data:name==="refund_claim_resolution"?claim():true,error:null}))
  m.charge.mockResolvedValue({...charge,amount_refunded:1500})
  m.list.mockResolvedValue({data:[refund],has_more:false})
  expect(await reconcileRefund(row,"full",1500,"owner")).toBe(true)
  expect(m.create).toHaveBeenCalledTimes(1)
})

it("does not finalize a credit associated with a different Stripe customer or mode",async()=>{
  m.rpc.mockImplementation(async name=>({data:name==="refund_claim_resolution"?{...claim(),action:"credit",amount_cents:500}:true,error:null}))
  m.creditList.mockResolvedValue({data:[{id:"cbtxn_test",customer:"wrong",livemode:true,amount:-500,currency:"usd",metadata:{refundRequestId:row.id}}],has_more:false})
  await expect(reconcileRefund(row,"credit",500,"owner")).rejects.toThrow("refund_credit_mismatch")
  expect(m.rpc).toHaveBeenCalledTimes(1)
  expect(m.credit).not.toHaveBeenCalled()
})
