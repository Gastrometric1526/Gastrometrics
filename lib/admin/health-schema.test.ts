import {describe,expect,it,vi} from "vitest"
import {checkHealthSchema,HEALTH_SCHEMA_PROBES} from "./health-schema"

describe("read-only schema health",()=>{
  it("probes recent columns with zero rows and only explicitly read-only GET RPCs, never outputs results",async()=>{
    const limit=vi.fn().mockResolvedValue({data:[{private:"must not appear"}],error:null}), select=vi.fn((_columns:string)=>({limit})), from=vi.fn((_table:string)=>({select})),rpc=vi.fn().mockResolvedValue({data:{email:"must not appear"},error:null})
    const rows=await checkHealthSchema({from,rpc})
    expect(rows).toHaveLength(HEALTH_SCHEMA_PROBES.length)
    expect(rows.every(r=>r.ok)).toBe(true)
    expect(limit.mock.calls.every(([count])=>count===0)).toBe(true)
    expect(select.mock.calls.every(([columns])=>columns!=="*")).toBe(true)
    expect(rpc.mock.calls.map(([fn,,opts])=>[fn,opts])).toEqual([["workspace_recovery_status",{get:true}],["refund_claim_status",{get:true}],["scanner_metric_summary",{get:true}],["workspace_settings_recovery_status",{get:true}]])
    expect(JSON.stringify(rows)).not.toContain("must not appear")
    expect(rows.some(r=>r.id==="0073"&&r.table==="purchase_receipt_returns")).toBe(true)
    expect(rows.some(r=>r.id==="0077"&&r.table==="workspace_settings_recovery_status")).toBe(true)
    expect(from).not.toHaveBeenCalledWith("workspace_recovery")
  })
  it("fails closed and sanitizes response errors rather than claiming migrations ran",async()=>{
    const from=vi.fn((table:string)=>({select:()=>({limit:async()=>({data:null,error:table==="barcode_aliases"?{code:"PGRST205",message:"sensitive"}:null})})})),rpc=vi.fn(async()=>{throw new Error("sensitive")})
    const rows=await checkHealthSchema({from,rpc})
    expect(rows.find(r=>r.table==="barcode_aliases")).toMatchObject({ok:false,code:"PGRST205"})
    expect(rows.find(r=>r.table==="workspace_recovery_status")).toMatchObject({ok:false,code:"unavailable"})
    expect(JSON.stringify(rows)).not.toContain("sensitive")
  })
})
