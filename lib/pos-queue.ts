/**
 * Device-local POS outbox. v2 keys explicitly bind an authenticated account
 * and a business. Never read or migrate the old business-only keys: ownership
 * of those records cannot be inferred. Storage errors fail closed.
 */
import type { PosOrder } from "@/types/pos"
import { mergeOrderEdit, orderWithoutCosts } from "@/lib/pos"
import { v4 as uuid } from "uuid"

export interface PosQueueScope { userId: string; businessId: string; epoch?: string | null }
export interface QueuedAttempt {
  id: string
  base: PosOrder | null
  mine: PosOrder
  /** Original desired edit before reconciliation, for later local touches. */
  desired: PosOrder
}
export interface QueuedOrder {
  base: PosOrder | null
  mine: PosOrder
  queuedAt: string
  epoch?: string | null
  version: string
  attempt: QueuedAttempt | null
  blocked?: boolean
}
/** Legacy queued entries belong to the initial generation only. Never replay after a workspace reset. */
export function matchesQueueEpoch(entry: Pick<QueuedOrder,"epoch">, epoch?: string|null):boolean {
  const initial="00000000-0000-0000-0000-000000000000"
  return !!epoch && (entry.epoch??initial)===epoch
}
export type PosQueue = Record<string, QueuedOrder>
interface QueueEnvelope { schema: 2; scope: PosQueueScope; orders: PosQueue }

export class PosQueueStorageError extends Error {
  constructor() { super("pos-queue-storage") }
}
const validScope = (s: PosQueueScope) => !!s.userId && !!s.businessId
export function posQueueKey(scope: PosQueueScope): string {
  if (!validScope(scope)) throw new PosQueueStorageError()
  return "gm_pos_queue:v2:" + encodeURIComponent(scope.userId) + ":" + encodeURIComponent(scope.businessId)
}
// A quota error must not silently lose a user's pending edit on SPA navigation.
// Scoped volatile recovery stays in memory only, never shown to another account.
const volatileByScope = new Map<string,PosQueue>()
let unloadRegistered=false
const warnOnUnload=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=""}
export function volatilePosQueue(scope:PosQueueScope):PosQueue {
  const key=posQueueKey(scope)
  let q=volatileByScope.get(key)
  if(!q){q=Object.create(null) as PosQueue;volatileByScope.set(key,q)}
  return q
}
export function protectVolatilePosQueue():void{
  if(typeof window==="undefined")return
  const unsaved=[...volatileByScope.values()].some(p=>Object.keys(p).length)
  if(unsaved&&!unloadRegistered){window.addEventListener("beforeunload",warnOnUnload);unloadRegistered=true}
  else if(!unsaved&&unloadRegistered){window.removeEventListener("beforeunload",warnOnUnload);unloadRegistered=false}
}
function orderValid(value: unknown, id: string): value is PosOrder {
  const x = value as PosOrder | null
  return !!x && typeof x === "object" && x.id === id && Array.isArray(x.items)
    && typeof x.updatedAt === "string" && (x.rev === undefined || Number.isSafeInteger(x.rev) && x.rev >= 0)
}
const DB_NAME = "gm-offline-outbox-v1"
const STORE = "orders"
function openQueueDb(): Promise<IDBDatabase> {
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(DB_NAME,1)
    req.onupgradeneeded=()=>req.result.createObjectStore(STORE)
    req.onerror=()=>reject(new PosQueueStorageError())
    req.onblocked=()=>reject(new PosQueueStorageError())
    req.onsuccess=()=>resolve(req.result)
  })
}
function validateQueue(scope:PosQueueScope,raw:unknown):PosQueue {
  if(raw===undefined||raw===null)return Object.create(null) as PosQueue
    const env = raw as QueueEnvelope
    if (!env || env.schema !== 2 || env.scope?.userId !== scope.userId || env.scope?.businessId !== scope.businessId
      || !env.orders || typeof env.orders !== "object" || Array.isArray(env.orders)) throw new PosQueueStorageError()
    const out: PosQueue = Object.create(null)
    for (const [id, q] of Object.entries(env.orders)) {
      if (!id || !q || typeof q.version !== "string" || !q.version || typeof q.queuedAt !== "string"
        || !orderValid(q.mine,id) || (q.base !== null && !orderValid(q.base,id))
        || (q.attempt !== null && (!q.attempt || !q.attempt.id || !orderValid(q.attempt.mine,id) || !orderValid(q.attempt.desired,id) || (q.attempt.base !== null && !orderValid(q.attempt.base,id))))) throw new PosQueueStorageError()
      out[id] = q
    }
    return out
}
// The migration and all edits occur in one IndexedDB read/write transaction.
// A migration marker (empty envelope) prevents stale localStorage resurrection.
// We only import a verifiably scoped v2 envelope, never a business-only key.
async function transaction<T>(scope:PosQueueScope,fn:(q:PosQueue)=>[T,boolean]):Promise<T>{
  const key=posQueueKey(scope)
  let db:IDBDatabase|undefined
  try{
    db=await openQueueDb()
    return await new Promise<T>((resolve,reject)=>{
      const tx=db!.transaction(STORE,"readwrite"),store=tx.objectStore(STORE)
      let result:T
      let failure:unknown
      let migrated=false
      let previous:string|null=null
      tx.onabort=()=>reject(failure??new PosQueueStorageError())
      tx.onerror=()=>reject(new PosQueueStorageError())
      tx.oncomplete=()=>{
        // Only remove the old value once the durable copy is committed.
        // Another scope is never touched, and a concurrent legacy value is preserved.
        if(migrated && previous!==null){
          try{if(localStorage.getItem(key)===previous)localStorage.removeItem(key)}catch{}
        }
        resolve(result)
      }
      const req=store.get(key)
      req.onsuccess=()=>{
        try{
          let envelope=req.result
          if(envelope===undefined){
            previous=localStorage.getItem(key)
            envelope=previous===null?null:JSON.parse(previous)
            migrated=true
          }
          const q=validateQueue(scope,envelope)
          const [next,changed]=fn(q);result=next
          if(changed||migrated)store.put({schema:2,scope:{userId:scope.userId,businessId:scope.businessId},orders:q} satisfies QueueEnvelope,key)
        }catch(error){failure=error;tx.abort()}
      }
    })
  }catch{throw new PosQueueStorageError()}
  finally{db?.close()}
}
export async function readQueue(scope:PosQueueScope):Promise<PosQueue>{
  return transaction(scope,q=>[q,false])
}
async function mutate<T>(scope:PosQueueScope,fn:(q:PosQueue)=>[T,boolean]):Promise<T>{
  return transaction(scope,fn)
}
const clean = (x: PosOrder | null) => x ? orderWithoutCosts(x) : null

/** Enqueue or replace a working copy; the original persisted base is retained. */
export async function enqueueOrder(scope: PosQueueScope, base: PosOrder | null, mine: PosOrder, attempt: QueuedAttempt | null = null, now = new Date()): Promise<QueuedOrder> {
  return mutate(scope,q=>{
    const prev=q[mine.id]
    const next:QueuedOrder={base:prev?prev.base:clean(base),mine:orderWithoutCosts(mine),queuedAt:prev?.queuedAt??now.toISOString(),epoch:prev?prev.epoch:scope.epoch,version:uuid(),
      attempt:prev?.attempt??(attempt?{id:attempt.id,base:clean(attempt.base),mine:orderWithoutCosts(attempt.mine),desired:orderWithoutCosts(attempt.desired)}:null),...(prev?.blocked?{blocked:true}:{})}
    q[mine.id]=next
    return [next,true]
  })
}

/** A confirmed scanner batch has a fixed operation and revision. Never replace
 * an existing pending edit; persist the receipt fence before any network write. */
export async function enqueueScannerOrder(scope:PosQueueScope,base:PosOrder|null,mine:PosOrder,operationId:string):Promise<QueuedOrder|null>{
  return mutate(scope,q=>{
    if(q[mine.id])return [null,false]
    const cleanMine=orderWithoutCosts(mine)
    const entry:QueuedOrder={base:clean(base),mine:cleanMine,queuedAt:new Date().toISOString(),epoch:scope.epoch,version:uuid(),attempt:{id:operationId,base:clean(base),mine:cleanMine,desired:cleanMine}}
    q[mine.id]=entry
    return [entry,true]
  })
}

/** Only acknowledge the exact version that was replayed, never a later edit. */
export async function dequeueOrder(scope: PosQueueScope, orderId: string, version: string): Promise<boolean> {
  return mutate(scope,q=>{
    if(q[orderId]?.version!==version) return [false,false]
    delete q[orderId]
    return [true,true]
  })
}
export async function prepareQueueAttempt(scope: PosQueueScope, entry: QueuedOrder, base: PosOrder | null, mine: PosOrder): Promise<QueuedOrder | null> {
  return mutate(scope,q=>{
    const fresh=q[entry.mine.id]
    if(fresh?.version!==entry.version || fresh.blocked) return [null,false]
    const next={...fresh,attempt:{id:uuid(),base:clean(base),mine:orderWithoutCosts(mine),desired:fresh.mine}}
    q[entry.mine.id]=next
    return [next,true]
  })
}
export async function clearQueueAttempt(scope:PosQueueScope,entry:QueuedOrder):Promise<void>{
  return mutate(scope,q=>{
    const fresh=q[entry.mine.id]
    if(!fresh || !entry.attempt || fresh.attempt?.id!==entry.attempt.id)return [undefined,false]
    q[entry.mine.id]={...fresh,attempt:null}
    return [undefined,true]
  })
}
export async function blockQueueOrder(scope: PosQueueScope, entry: QueuedOrder): Promise<void> {
  return mutate(scope,q=>{
    const fresh=q[entry.mine.id]
    if(!fresh || (fresh.version!==entry.version && fresh.attempt?.id!==entry.attempt?.id)) return [undefined,false]
    q[entry.mine.id]={...fresh,blocked:true}
    return [undefined,true]
  })
}

// Canonical comparison ignores only revision and redacted costs; a changed
// server order is NOT proof an earlier network attempt was free to repeat.
function canonical(x: unknown): string {
  if(x===null||typeof x!=="object") return JSON.stringify(x)
  if(Array.isArray(x)) return "["+x.map(canonical).join(",")+"]"
  const r=x as Record<string,unknown>
  return "{"+Object.keys(r).filter(k=>r[k]!==undefined).sort().map(k=>JSON.stringify(k)+":"+canonical(r[k])).join(",")+"}"
}
function sameOrder(a: PosOrder | null,b: PosOrder | null): boolean {
  if(!a||!b) return a===b
  const {rev:_a,...ac}=orderWithoutCosts(a)
  const {rev:_b,...bc}=orderWithoutCosts(b)
  return canonical(ac)===canonical(bc)
}
function sameRevision(a:PosOrder|null,b:PosOrder|null):boolean {
  return !!a===!!b && a?.rev===b?.rev && sameOrder(a,b)
}
/** Preserve absent legacy voids for kitchen-only RLS (0054). */
export function mergeQueuedEdit(base: PosOrder|null,mine: PosOrder,theirs: PosOrder):PosOrder {
  const merged=mergeOrderEdit(base,mine,theirs)
  if(theirs.voids===undefined && !merged.voids?.length) delete merged.voids
  return merged
}

export type ReplayDecision =
  | { kind: "write"; base: PosOrder|null; mine: PosOrder }
  | { kind: "ack"; saved: PosOrder }
  | { kind: "blocked" }

/** Decide before writing. An ambiguous acknowledgement must never repeat an
 * already-applied quantity delta or recreate a possibly closed order. */
export function decideQueueReplay(entry:QueuedOrder,server:PosOrder|null):ReplayDecision {
  if(entry.blocked) return {kind:"blocked"}
  if(entry.attempt){
    const attempt=entry.attempt
    if(server && server.rev!==undefined && server.rev >= (attempt.base?.rev??0)+1 && sameOrder(server,attempt.mine)) {
      return {kind:"ack",saved:server}
    }
    // A previous write definitely did not advance an existing revision.
    if(!attempt.base || !sameRevision(attempt.base,server)) return {kind:"blocked"}
  }
  if(!server){
    return entry.base ? {kind:"blocked"} : {kind:"write",base:null,mine:entry.mine}
  }
  if(sameOrder(server,entry.mine)) return {kind:"ack",saved:server}
  if(!entry.base) return {kind:"blocked"}
  return {kind:"write",base:server,mine:sameRevision(entry.base,server)?entry.mine:mergeQueuedEdit(entry.base,entry.mine,server)}
}

/** If another tap arrived during the write, rebase it on the acknowledged
 * server snapshot. Do not remove the newer edit. */
export async function acknowledgeQueueAttempt(scope:PosQueueScope,entry:QueuedOrder,saved:PosOrder):Promise<boolean>{
  return mutate(scope,q=>{
    const fresh=q[entry.mine.id]
    if(!fresh) return [true,false]
    if(fresh.version===entry.version && fresh.attempt?.id===entry.attempt?.id && (!entry.attempt || sameOrder(fresh.mine,entry.attempt.desired))){
      delete q[entry.mine.id]
      return [true,true]
    }
    if(fresh.attempt?.id!==entry.attempt?.id) return [false,false]
    const mine=mergeQueuedEdit(entry.attempt?.desired??entry.mine,fresh.mine,saved)
    q[entry.mine.id]={...fresh,base:orderWithoutCosts(saved),mine:orderWithoutCosts(mine),attempt:null,version:uuid()}
    return [false,true]
  })
}

/** Single flight across tabs where supported. The inner attempt is durable
 * before sending, so a failed local acknowledgement is safely reconciled. */
export async function withQueueReplayLock(scope:PosQueueScope,fn:()=>Promise<void>):Promise<void>{
  if(typeof navigator!=="undefined"&&navigator.locks){
    await navigator.locks.request(posQueueKey(scope)+":replay",{ifAvailable:true},async lock=>{if(lock)await fn()})
  }else throw new PosQueueStorageError()
}

/** Overlay only this authenticated scope; do not revive a closed existing order. */
export function overlayQueued(orders:PosOrder[],queue:PosQueue):PosOrder[]{
  const ids=new Set(orders.map(o=>o.id))
  const out=orders.map(o=>queue[o.id]&&!queue[o.id].blocked?queue[o.id].mine:o)
  for(const q of Object.values(queue)) if(!ids.has(q.mine.id)&&!q.base&&!q.blocked&&!q.attempt)out.push(q.mine)
  return out
}
