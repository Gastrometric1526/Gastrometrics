import { beforeEach, describe, expect, it, vi } from "vitest"
import { reconcileRefund } from "./refund-reconciliation"
import type { RefundRow } from "./refunds"
const m=vi.hoisted(()=>({rpc:vi.fn(),retrieve:vi.fn(),invoicePayments:vi.fn(),list:vi.fn(),create:vi.fn(),creditList:vi.fn(),credit:vi.fn()}))
vi.mock("@/lib/supabase/admin",()=>({getSupabaseAdminClient:()=>({from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{stripe_customer_id:"cus_test"},error:null})})})}),rpc:m.rpc})}))
vi.mock("@/lib/stripe/client",()=>({getStripeClient:()=>({invoices:{retrieve:m.retrieve},invoicePayments:{list:m.invoicePayments},refunds:{list:m.list,create:m.create},customers:{listBalanceTransactions:m.creditList,createBalanceTransaction:m.credit}})}))
const row={id:"synthetic",account_id:"owner",invoice_id:"in_test",payment_intent_id:"pi_test",amount_cents:1500,currency:"usd"} as RefundRow
const claim=()=>({request_id:row.id,action:"full",amount_cents:1500,currency:"usd",created_at:new Date().toISOString(),confirmed_at:null})
const refund={id:"re_test",status:"succeeded",amount:1500,currency:"usd",metadata:{refundRequestId:row.id}}
beforeEach(()=>{
  vi.resetAllMocks()
  m.retrieve.mockResolvedValue({customer:"cus_test",status:"paid",currency:"usd",amount_paid:1500})
  m.invoicePayments.mockResolvedValue({data:[{payment:{payment_intent:"pi_test"}}]})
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
  m.creditList.mockResolvedValue({data:[{id:"cbtxn_test",amount:-500,currency:"usd",metadata:{refundRequestId:row.id}}],has_more:false})
  expect(await reconcileRefund(row,"credit",500,"owner")).toBe(true)
  expect(m.credit).not.toHaveBeenCalled()
  expect(m.rpc).toHaveBeenLastCalledWith("refund_finish_resolution",expect.objectContaining({p_external:"cbtxn_test",p_amount:500}))
})

it("uses the same immutable ledger key for a new credit and checks response",async()=>{
  m.rpc.mockImplementation(async(name)=>({error:null,data:name==="refund_claim_resolution"?{...claim(),action:"credit",amount_cents:500}:true}))
  m.creditList.mockResolvedValue({data:[],has_more:false})
  m.credit.mockResolvedValue({id:"cbtxn_test",amount:-500,currency:"usd",metadata:{refundRequestId:row.id}})
  expect(await reconcileRefund(row,"credit",500,"owner")).toBe(true)
  expect(m.credit).toHaveBeenCalledWith("cus_test",expect.objectContaining({amount:-500}),{idempotencyKey:"gm-refund-resolution-synthetic"})
})

it("a recent untagged negative balance adjustment requires assisted review, not another credit",async()=>{
  m.retrieve.mockResolvedValue({customer:"cus_test",status:"paid",currency:"usd",amount_paid:1500,created:100})
  m.rpc.mockImplementation(async(name)=>({error:null,data:name==="refund_claim_resolution"?{...claim(),action:"credit",amount_cents:500}:true}))
  m.creditList.mockResolvedValue({data:[{id:"legacy",amount:-500,currency:"usd",created:101,metadata:{}}],has_more:false})
  expect(await reconcileRefund(row,"credit",500,"owner")).toBe(false)
  expect(m.credit).not.toHaveBeenCalled()
})
