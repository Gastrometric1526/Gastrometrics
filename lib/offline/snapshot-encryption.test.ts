// @vitest-environment node
import { beforeEach,afterEach,describe,it,expect,vi } from "vitest"
import { IDBFactory } from "fake-indexeddb"
import { webcrypto } from "node:crypto"
import { setSnapshotScope,clearSnapshot,snapshotStatus,saveSnapshot,unlockSnapshot,validateSnapshotEpoch,getSnapshotGeneration } from "@/public/offline-snapshot-store.mjs"
const phrase="Synthetic strong phrase!"
const data=()=>({schema:2,capabilities:{recipes:true,inventory:true,menus:true},userId:"owner",businessId:"business",epoch:"epoch-one",createdAt:Date.now(),expiresAt:Date.now()+3600000,recipes:[{name:"Private recipe"}],inventory:[],menus:[]})
async function inspect(){
  const db=await new Promise<IDBDatabase>((resolve,reject)=>{const req=indexedDB.open("gm-private-offline-v1",1);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})
  try{return await new Promise<any>((resolve,reject)=>{const req=db.transaction("active").objectStore("active").get("scope");req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}finally{db.close()}
}
describe("encrypted scoped offline copy",()=>{
  beforeEach(()=>{vi.stubGlobal("indexedDB",new IDBFactory());vi.stubGlobal("crypto",webcrypto)})
  afterEach(()=>vi.unstubAllGlobals())
  it("persists only authenticated ciphertext and fresh salt/iv; wrong phrase and wrong scope fail",async()=>{
    await setSnapshotScope("owner","business");await validateSnapshotEpoch("owner","business","epoch-one");const gen=await setSnapshotScope("owner","business")
    const original=data()
    await saveSnapshot(original,phrase,gen)
    const a=await inspect()
    expect(JSON.stringify(a)).not.toContain("Private recipe")
    expect(JSON.stringify(a)).not.toContain(phrase)
    expect(a.snapshot.cipher).toBeInstanceOf(ArrayBuffer)
    expect(await unlockSnapshot("business",phrase)).toEqual(original)
    await expect(unlockSnapshot("other",phrase)).rejects.toThrow("no_snapshot")
    await expect(unlockSnapshot("business","totally wrong phrase")).rejects.toThrow()
    await saveSnapshot(data(),phrase,gen)
    const b=await inspect()
    expect(b.snapshot.salt).not.toEqual(a.snapshot.salt)
    expect(b.snapshot.iv).not.toEqual(a.snapshot.iv)
  })
  it("clears on tenant/account/signout and fences late async saves",async()=>{
    await setSnapshotScope("owner","business");await validateSnapshotEpoch("owner","business","epoch-one");const gen=await setSnapshotScope("owner","business")
    await saveSnapshot(data(),phrase,gen)
    await setSnapshotScope("owner","other")
    expect(await snapshotStatus("business")).toBeNull()
    await expect(saveSnapshot(data(),phrase,gen)).rejects.toThrow("scope_changed")
    await setSnapshotScope("owner","business");await validateSnapshotEpoch("owner","business","epoch-one");const g2=await setSnapshotScope("owner","business")
    await saveSnapshot(data(),phrase,g2)
    await setSnapshotScope("another","business")
    expect(await snapshotStatus("business")).toBeNull()
    await setSnapshotScope("owner","business");await validateSnapshotEpoch("owner","business","epoch-one");const g3=await setSnapshotScope("owner","business")
    await saveSnapshot(data(),phrase,g3)
    await setSnapshotScope(null,null)
    expect(await snapshotStatus("business")).toBeNull()
  })
  it("rejects prior schema, blocked module payloads, and writes racing a plan change",async()=>{
    await setSnapshotScope("owner","business")
    await validateSnapshotEpoch("owner","business","epoch-one")
    const g=await setSnapshotScope("owner","business")
    await expect(saveSnapshot({...data(),schema:1},phrase,g)).rejects.toThrow("invalid_snapshot")
    await expect(saveSnapshot({...data(),capabilities:{recipes:true,inventory:false,menus:false},inventory:[{name:"locked stock"}]},phrase,g)).rejects.toThrow("invalid_snapshot")
    await saveSnapshot(data(),phrase,g)
    await validateSnapshotEpoch("owner","business","downgraded-token")
    // Delayed earlier check response cannot resurrect a superseded grant.
    expect(await validateSnapshotEpoch("owner","business","epoch-one",g)).toBe(false)
    expect(await snapshotStatus("business")).toBeNull()
    await expect(saveSnapshot(data(),phrase,g)).rejects.toThrow("scope_changed")
    const next=await setSnapshotScope("owner","business")
    const foodie={...data(),epoch:"downgraded-token",capabilities:{recipes:true,inventory:false,menus:false}}
    await saveSnapshot(foodie,phrase,next)
    expect(await unlockSnapshot("business",phrase)).toEqual(foodie)
  })
  it("scope-fences the Settings off switch and prevents old writes from reviving a removed copy",async()=>{
    await setSnapshotScope("owner","business");await validateSnapshotEpoch("owner","business","epoch-one")
    const prior=(await getSnapshotGeneration("owner","business"))!
    await saveSnapshot(data(),phrase,prior)
    expect(await snapshotStatus("business","another")).toBeNull()
    expect(await clearSnapshot("another","business",prior)).toBe(false)
    expect(await clearSnapshot("owner","other",prior)).toBe(false)
    expect(await snapshotStatus("business","owner")).not.toBeNull()
    expect(await clearSnapshot("owner","business",prior)).toBe(true)
    expect(await snapshotStatus("business","owner")).toBeNull()
    expect(await getSnapshotGeneration("owner","business")).not.toBe(prior)
    await expect(saveSnapshot(data(),phrase,prior)).rejects.toThrow("scope_changed")
    await validateSnapshotEpoch("owner","business","epoch-one")
    const fresh=(await getSnapshotGeneration("owner","business"))!
    await saveSnapshot(data(),phrase,fresh)
    expect(await clearSnapshot("owner","business",prior)).toBe(false)
    expect(await unlockSnapshot("business",phrase)).toMatchObject({userId:"owner"})
  })
  it("clears when server epoch changes or the expiry elapses",async()=>{
    await setSnapshotScope("owner","business");await validateSnapshotEpoch("owner","business","epoch-one");const g=await setSnapshotScope("owner","business")
    await saveSnapshot(data(),phrase,g)
    expect(await validateSnapshotEpoch("owner","business","epoch-new")).toBe(false)
    expect(await snapshotStatus("business")).toBeNull()
    await setSnapshotScope("owner","business");await validateSnapshotEpoch("owner","business","epoch-one");const g2=await setSnapshotScope("owner","business")
    const p={...data(),expiresAt:Date.now()+2000}
    await saveSnapshot(p,phrase,g2)
    vi.spyOn(Date,"now").mockReturnValue(p.expiresAt+1)
    expect(await snapshotStatus("business")).toBeNull()
    vi.restoreAllMocks()
    await clearSnapshot()
  })
})
