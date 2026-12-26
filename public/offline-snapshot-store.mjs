// One encrypted owner snapshot for one browser/account/business. No key or
// passphrase is persisted. Scope changes invalidate pending async writes.
const NAME="gm-private-offline-v1", STORE="active", KEY="scope"
const TTL=24*60*60*1000
const encode=new TextEncoder(), decode=new TextDecoder()
function open(){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(NAME,1)
    req.onupgradeneeded=()=>req.result.createObjectStore(STORE)
    req.onerror=()=>reject(req.error);req.onblocked=()=>reject(new Error("storage_blocked"))
    req.onsuccess=()=>resolve(req.result)
  })
}
async function transact(fn){
  const db=await open()
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE,"readwrite"),store=tx.objectStore(STORE),req=store.get(KEY)
    let result, failure
    tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(failure||tx.error)
    req.onsuccess=()=>{try{const [state,value]=fn(req.result);result=value;if(state!==undefined)store.put(state,KEY)}catch(err){failure=err;tx.abort()}}
  })}finally{db.close()}
}
const validCaps=c=>c?.recipes===true&&typeof c.inventory==="boolean"&&typeof c.menus==="boolean"
const validStored=s=>s?.schema===2&&validCaps(s.capabilities)&&Number.isFinite(s.expiresAt)&&s.expiresAt>Date.now()
const newScope=(userId,businessId)=>({userId,businessId,generation:crypto.randomUUID(),authorizedEpoch:null,snapshot:null})
export async function setSnapshotScope(userId,businessId){
  return transact(s=>{
    if(!userId)return [newScope(null,null),null]
    if(s?.userId===userId&&s?.businessId===businessId)return [undefined,s.generation]
    const next=newScope(userId,businessId);return [next,next.generation]
  })
}
export async function purgeForeignSnapshot(userId){
  return transact(s=>{
    if(s&&(!userId||s.userId!==userId))return [newScope(null,null),true]
    return [undefined,false]
  })
}
export async function getSnapshotGeneration(userId,businessId){
  return transact(s=>[undefined,s?.userId===userId&&s?.businessId===businessId?s.generation:null])
}
/** With explicit identity, only the matching active generation can be erased. The
 * offline reader and sign-out paths may still clear the one device copy unconditionally.
 * @param {string=} userId
 * @param {string=} businessId
 * @param {string=} generation
 */
export async function clearSnapshot(userId,businessId,generation){
  return transact(s=>{
    if(userId!==undefined&&(s?.userId!==userId||s?.businessId!==businessId||generation!==undefined&&s.generation!==generation))return [undefined,false]
    return [newScope(s?.userId??null,s?.businessId??null),true]
  })
}
/** @param {string} businessId
 * @param {string=} userId
 */
export async function snapshotStatus(businessId,userId){
  return transact(s=>{
    if(s?.snapshot && !validStored(s.snapshot))return [{...s,snapshot:null},null]
    if(!s?.snapshot||s.businessId!==businessId||userId!==undefined&&s.userId!==userId)return [undefined,null]
    const {createdAt,expiresAt,epoch,capabilities}=s.snapshot
    return [undefined,{createdAt,expiresAt,epoch,capabilities}]
  })
}
export async function validateSnapshotEpoch(userId,businessId,epoch,expectedGeneration=undefined){
  return transact(s=>{
    if(s?.userId!==userId||s?.businessId!==businessId||expectedGeneration!==undefined&&s.generation!==expectedGeneration)return [undefined,false]
    if(typeof epoch!=="string"||!epoch)return [undefined,false]
    if(s.authorizedEpoch!==epoch||s.snapshot&&(!validStored(s.snapshot)||s.snapshot.epoch!==epoch)){
      const retained=!s.snapshot||validStored(s.snapshot)&&s.snapshot.epoch===epoch
      return [{...newScope(userId,businessId),authorizedEpoch:epoch},retained]
    }
    return [undefined,true]
  })
}
function aad(s){return encode.encode(JSON.stringify([2,s.userId,s.businessId,s.generation,s.createdAt,s.expiresAt,s.epoch,s.capabilities.recipes,s.capabilities.inventory,s.capabilities.menus]))}
async function keyFor(passphrase,salt){
  const base=await crypto.subtle.importKey("raw",encode.encode(passphrase),"PBKDF2",false,["deriveKey"])
  return crypto.subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",salt,iterations:600000},base,{name:"AES-GCM",length:256},false,["encrypt","decrypt"])
}
export async function saveSnapshot(payload,passphrase,generation){
  if(typeof passphrase!=="string"||passphrase.length<12)throw new Error("passphrase_short")
  if(payload?.schema!==2||!validCaps(payload.capabilities)||!Array.isArray(payload.recipes)||!Array.isArray(payload.inventory)||!Array.isArray(payload.menus)||(!payload.capabilities.inventory&&payload.inventory.length>0)||(!payload.capabilities.menus&&payload.menus.length>0)||typeof payload.userId!=="string"||typeof payload.businessId!=="string"||typeof payload.epoch!=="string"||!Number.isFinite(payload.createdAt)||!Number.isFinite(payload.expiresAt)||payload.expiresAt<=Date.now()||payload.expiresAt-payload.createdAt>TTL||payload.createdAt>Date.now()+60000)throw new Error("invalid_snapshot")
  const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12))
  const meta={schema:2,capabilities:payload.capabilities,userId:payload.userId,businessId:payload.businessId,generation,createdAt:payload.createdAt,expiresAt:payload.expiresAt,epoch:payload.epoch}
  const key=await keyFor(passphrase,salt)
  const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad(meta)},key,encode.encode(JSON.stringify(payload)))
  return transact(s=>{
    if(s?.userId!==meta.userId||s?.businessId!==meta.businessId||s.generation!==generation||s.authorizedEpoch!==meta.epoch)throw new Error("scope_changed")
    return [{...s,snapshot:{...meta,salt,iv,cipher}},true]
  })
}
export async function unlockSnapshot(businessId,passphrase){
  const snap=await transact(s=>{
    if(s?.snapshot&&!validStored(s.snapshot))return [{...s,snapshot:null},null]
    return [undefined,s?.businessId===businessId?s.snapshot:null]
  })
  if(!snap)throw new Error("no_snapshot")
  const key=await keyFor(passphrase,snap.salt)
  const plaintext=await crypto.subtle.decrypt({name:"AES-GCM",iv:snap.iv,additionalData:aad(snap)},key,snap.cipher)
  const data=JSON.parse(decode.decode(plaintext))
  if(data.schema!==2||!validCaps(data.capabilities)||data.capabilities.inventory!==snap.capabilities.inventory||data.capabilities.menus!==snap.capabilities.menus||(!data.capabilities.inventory&&data.inventory?.length>0)||(!data.capabilities.menus&&data.menus?.length>0)||data.userId!==snap.userId||data.businessId!==businessId||data.epoch!==snap.epoch||data.expiresAt!==snap.expiresAt||data.expiresAt<=Date.now())throw new Error("invalid_snapshot")
  // The account/business may have changed during expensive key derivation.
  const alive=await transact(s=>[undefined,s?.generation===snap.generation&&s?.snapshot?.createdAt===snap.createdAt])
  if(!alive)throw new Error("scope_changed")
  return data
}
