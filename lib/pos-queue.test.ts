// @vitest-environment jsdom
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest"
import { acknowledgeQueueAttempt, blockQueueOrder, clearQueueAttempt, decideQueueReplay, dequeueOrder, enqueueOrder, overlayQueued, posQueueKey, prepareQueueAttempt, readQueue, withQueueReplayLock } from "@/lib/pos-queue"
import type { PosOrder } from "@/types/pos"

const A={userId:"user-a",businessId:"main"}
const B={userId:"user-b",businessId:"main"}
const other={userId:"user-a",businessId:"other"}
const o=(id:string,n:number,rev?:number):PosOrder=>({id,tableId:"t",tableLabel:"5",areaName:null,channel:"dine_in",guests:n,waiter:null,openedAt:"",status:"open",items:[],updatedAt:String(n),...(rev===undefined?{}:{rev})})
function lockMock(){
  const held=new Set<string>()
  return {request:async(name:string,arg:any,fn?:any)=>{
    const callback=fn??arg
    if(held.has(name)&&arg?.ifAvailable)return callback(null)
    while(held.has(name))await Promise.resolve()
    held.add(name)
    try{return await callback({name})}finally{held.delete(name)}
  }}
}
describe("versioned and account-scoped POS outbox",()=>{
  beforeEach(()=>{localStorage.clear();Object.defineProperty(navigator,"locks",{configurable:true,value:lockMock()})})
  afterEach(()=>{vi.restoreAllMocks();Reflect.deleteProperty(navigator,"locks")})
  it("isolates accounts and businesses and never reads, migrates or deletes ambiguous legacy queue",async()=>{
    const legacy=JSON.stringify({secret:{mine:o("secret",77)}})
    localStorage.setItem("gm_pos_queue:main",legacy)
    await enqueueOrder(A,o("a",1),o("a",2))
    expect(Object.keys(readQueue(A))).toEqual(["a"])
    expect(Object.keys(readQueue(B))).toEqual([])
    expect(Object.keys(readQueue(other))).toEqual([])
    await enqueueOrder(B,null,o("b",3))
    expect(readQueue(A).b).toBeUndefined()
    expect(readQueue(B).a).toBeUndefined()
    expect(localStorage.getItem("gm_pos_queue:main")).toBe(legacy)
  })
  it("checks envelope ownership and preserves corrupted or wrong-scope content",async()=>{
    const tampered=JSON.stringify({schema:2,scope:B,orders:{}})
    localStorage.setItem(posQueueKey(A),tampered)
    expect(()=>readQueue(A)).toThrow("pos-queue-storage")
    await expect(enqueueOrder(A,null,o("a",2))).rejects.toThrow("pos-queue-storage")
    expect(localStorage.getItem(posQueueKey(A))).toBe(tampered)
  })
  it("keeps the first base and refuses stale acknowledgement after a later edit",async()=>{
    const q1=await enqueueOrder(A,o("a",1,2),o("a",2,2))
    const q2=await enqueueOrder(A,o("a",2,2),o("a",3,2))
    expect(q2.base?.guests).toBe(1)
    expect(q2.mine.guests).toBe(3)
    expect(await dequeueOrder(A,"a",q1.version)).toBe(false)
    expect(await dequeueOrder(A,"a",q2.version)).toBe(true)
  })
  it("keeps new offline orders and never revives older closed orders",async()=>{
    await enqueueOrder(A,o("a",1),o("a",5))
    await enqueueOrder(A,null,o("nuevo",2))
    const q=await enqueueOrder(A,o("cerrado",1),o("cerrado",4))
    const shown=overlayQueued([o("a",1),o("b",1)],readQueue(A))
    expect(shown.find(x=>x.id==="a")?.guests).toBe(5)
    expect(shown.map(x=>x.id).sort()).toEqual(["a","b","nuevo"])
    expect(decideQueueReplay(q,null)).toEqual({kind:"blocked"})
    await blockQueueOrder(A,q)
    expect(readQueue(A).cerrado.blocked).toBe(true)
  })
  it("retains a pending edit changed during network write and reconciles exact lost acknowledgement",async()=>{
    const base=o("a",1,5),mine=o("a",2,5)
    const entry=await enqueueOrder(A,base,mine)
    const prepared=(await prepareQueueAttempt(A,entry,base,mine))!
    const saved=o("a",2,6)
    expect(decideQueueReplay(prepared,saved)).toEqual({kind:"ack",saved})
    await enqueueOrder(A,mine,o("a",3,5))
    const current=readQueue(A).a
    expect(decideQueueReplay(current,saved)).toEqual({kind:"ack",saved})
    expect(await acknowledgeQueueAttempt(A,current,saved)).toBe(false)
    const after=readQueue(A).a
    expect(after.base?.rev).toBe(6)
    expect(after.mine.guests).toBe(3)
    expect(after.attempt).toBeNull()
  })
  it("does not reapply a potentially applied delta after a newer server revision or recreate a possibly closed insert",async()=>{
    const base=o("a",1,5),mine=o("a",2,5)
    const entry=await enqueueOrder(A,base,mine)
    const prepared=(await prepareQueueAttempt(A,entry,base,mine))!
    expect(decideQueueReplay(prepared,o("a",4,7))).toEqual({kind:"blocked"})
    expect(decideQueueReplay(prepared,base).kind).toBe("write")
    expect(decideQueueReplay(prepared,null).kind).toBe("blocked")
    const newEntry=await enqueueOrder(A,null,o("new",1))
    const newPrepared=(await prepareQueueAttempt(A,newEntry,null,newEntry.mine))!
    expect(decideQueueReplay(newPrepared,null).kind).toBe("blocked")
    await clearQueueAttempt(A,prepared)
    expect(readQueue(A).a.attempt).toBeNull()
  })
  it("throws on quota/write/read errors instead of saying the queue was saved, preserving old bytes",async()=>{
    await enqueueOrder(A,null,o("a",1))
    const prior=localStorage.getItem(posQueueKey(A))
    const spy=vi.spyOn(Storage.prototype,"setItem").mockImplementation(()=>{throw new DOMException("quota","QuotaExceededError")})
    await expect(enqueueOrder(A,null,o("b",2))).rejects.toThrow("pos-queue-storage")
    spy.mockRestore()
    expect(localStorage.getItem(posQueueKey(A))).toBe(prior)
    vi.spyOn(Storage.prototype,"getItem").mockImplementation(()=>{throw new DOMException("denied","SecurityError")})
    expect(()=>readQueue(A)).toThrow("pos-queue-storage")
  })
  it("takes a replay lock for the same scope; another scope does not contend; no-lock browsers fail closed",async()=>{
    let finish!:()=>void
    const hold=new Promise<void>(r=>{finish=r})
    const first=withQueueReplayLock(A,()=>hold)
    const duplicate=vi.fn(async()=>{})
    await withQueueReplayLock(A,duplicate)
    expect(duplicate).not.toHaveBeenCalled()
    await withQueueReplayLock(B,duplicate)
    expect(duplicate).toHaveBeenCalledOnce()
    finish();await first
    Reflect.deleteProperty(navigator,"locks")
    await expect(enqueueOrder(A,null,o("a",2))).rejects.toThrow("pos-queue-storage")
    await expect(withQueueReplayLock(A,duplicate)).rejects.toThrow("pos-queue-storage")
  })
})
