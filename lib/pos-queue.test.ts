// @vitest-environment jsdom
import { IDBFactory, IDBObjectStore } from "fake-indexeddb"
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest"
import { acknowledgeQueueAttempt, blockQueueOrder, clearQueueAttempt, decideQueueReplay, dequeueOrder, enqueueOrder, enqueueScannerOrder, matchesQueueEpoch, overlayQueued, posQueueKey, prepareQueueAttempt, readQueue, withQueueReplayLock } from "@/lib/pos-queue"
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
  beforeEach(()=>{localStorage.clear();vi.stubGlobal("indexedDB",new IDBFactory());Object.defineProperty(navigator,"locks",{configurable:true,value:lockMock()})})
  afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();Reflect.deleteProperty(navigator,"locks")})
  it("isolates accounts and businesses and never reads, migrates or deletes ambiguous legacy queue",async()=>{
    const legacy=JSON.stringify({secret:{mine:o("secret",77)}})
    localStorage.setItem("gm_pos_queue:main",legacy)
    await enqueueOrder(A,o("a",1),o("a",2))
    expect(Object.keys(await readQueue(A))).toEqual(["a"])
    expect(Object.keys(await readQueue(B))).toEqual([])
    expect(Object.keys(await readQueue(other))).toEqual([])
    await enqueueOrder(B,null,o("b",3))
    expect((await readQueue(A)).b).toBeUndefined()
    expect((await readQueue(B)).a).toBeUndefined()
    expect(localStorage.getItem("gm_pos_queue:main")).toBe(legacy)
  })
  it("migrates only a scoped v2 queue once and commits concurrent changes atomically",async()=>{
    const entry={base:null,mine:o("migrated",1),queuedAt:"now",version:"legacy-v",attempt:null}
    const raw=JSON.stringify({schema:2,scope:A,orders:{migrated:entry}})
    localStorage.setItem(posQueueKey(A),raw)
    expect((await readQueue(A)).migrated.mine.id).toBe("migrated")
    expect(localStorage.getItem(posQueueKey(A))).toBeNull()
    await Promise.all([enqueueOrder(A,null,o("x",2)),enqueueOrder(A,null,o("y",3))])
    expect(Object.keys(await readQueue(A)).sort()).toEqual(["migrated","x","y"])
    await dequeueOrder(A,"migrated","legacy-v")
    localStorage.setItem(posQueueKey(A),raw)
    expect((await readQueue(A)).migrated).toBeUndefined()
  })
  it("checks envelope ownership and preserves corrupted or wrong-scope content",async()=>{
    const tampered=JSON.stringify({schema:2,scope:B,orders:{}})
    localStorage.setItem(posQueueKey(A),tampered)
    await expect(readQueue(A)).rejects.toThrow("pos-queue-storage")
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
  it("writes the exact scanner attempt before transmission and rejects concurrent replacement",async()=>{
    const base=o("scan",1,2),mine=o("scan",3,2)
    const [first,second]=await Promise.all([enqueueScannerOrder(A,base,mine,"original"),enqueueScannerOrder(A,base,o("scan",4,2),"duplicate")])
    expect(first?.attempt?.id).toBe("original")
    expect(second).toBeNull()
    const persisted=(await readQueue(A)).scan
    expect(persisted.attempt?.id).toBe("original")
    expect(decideQueueReplay(persisted,o("scan",2,3)).kind).toBe("blocked")
    expect(await acknowledgeQueueAttempt(A,persisted,{...mine,rev:3})).toBe(true)
    expect((await readQueue(A)).scan).toBeUndefined()
  })
  it("keeps new offline orders and never revives older closed orders",async()=>{
    await enqueueOrder(A,o("a",1),o("a",5))
    await enqueueOrder(A,null,o("nuevo",2))
    const q=await enqueueOrder(A,o("cerrado",1),o("cerrado",4))
    const shown=overlayQueued([o("a",1),o("b",1)],await readQueue(A))
    expect(shown.find(x=>x.id==="a")?.guests).toBe(5)
    expect(shown.map(x=>x.id).sort()).toEqual(["a","b","nuevo"])
    expect(decideQueueReplay(q,null)).toEqual({kind:"blocked"})
    await blockQueueOrder(A,q)
    expect((await readQueue(A)).cerrado.blocked).toBe(true)
  })
  it("retains a pending edit changed during network write and reconciles exact lost acknowledgement",async()=>{
    const base=o("a",1,5),mine=o("a",2,5)
    const entry=await enqueueOrder(A,base,mine)
    const prepared=(await prepareQueueAttempt(A,entry,base,mine))!
    const saved=o("a",2,6)
    expect(decideQueueReplay(prepared,saved)).toEqual({kind:"ack",saved})
    await enqueueOrder(A,mine,o("a",3,5))
    const current=(await readQueue(A)).a
    expect(decideQueueReplay(current,saved)).toEqual({kind:"ack",saved})
    expect(await acknowledgeQueueAttempt(A,current,saved)).toBe(false)
    const after=(await readQueue(A)).a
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
    expect((await readQueue(A)).a.attempt).toBeNull()
  })
  it("throws on quota/write/read errors instead of saying the queue was saved, preserving old bytes",async()=>{
    await enqueueOrder(A,null,o("a",1))
    const prior=await readQueue(A)
    const spy=vi.spyOn(IDBObjectStore.prototype,"put").mockImplementation(()=>{throw new DOMException("quota","QuotaExceededError")})
    await expect(enqueueOrder(A,null,o("b",2))).rejects.toThrow("pos-queue-storage")
    spy.mockRestore()
    expect(await readQueue(A)).toEqual(prior)
    vi.spyOn(indexedDB,"open").mockImplementation(()=>{throw new DOMException("denied","SecurityError")})
    await expect(readQueue(A)).rejects.toThrow("pos-queue-storage")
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
    await expect(enqueueOrder(A,null,o("a",2))).resolves.toMatchObject({mine:{id:"a"}})
    await expect(withQueueReplayLock(A,duplicate)).rejects.toThrow("pos-queue-storage")
  })
})

it("binds queued edits to the generation they were made in and preserves blocked stale work",async()=>{
  vi.stubGlobal("indexedDB",new IDBFactory())
  const initial="00000000-0000-0000-0000-000000000000", next="aaaaaaaa-1111-1111-1111-111111111111"
  const first=await enqueueOrder({...A,epoch:initial},null,o("old",1))
  expect(matchesQueueEpoch(first,initial)).toBe(true)
  expect(matchesQueueEpoch({epoch:null},initial)).toBe(true)
  expect(matchesQueueEpoch({epoch:null},next)).toBe(false)
  expect(matchesQueueEpoch(first,next)).toBe(false)
  const later=await enqueueOrder({...A,epoch:next},null,o("old",2))
  expect(later.epoch).toBe(initial)
  await blockQueueOrder({...A,epoch:next},later)
  expect((await readQueue(A)).old.blocked).toBe(true)
  const fresh=await enqueueOrder({...A,epoch:next},null,o("new",1))
  expect(matchesQueueEpoch(fresh,next)).toBe(true)
  vi.unstubAllGlobals()
})
