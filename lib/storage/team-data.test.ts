import { beforeEach, describe, expect, it, vi } from "vitest"
import { usesTeamRoute } from "./team-data"
import { resetAllStorageCaches } from "./supabase-cache"
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock("@/lib/supabase/client", () => ({ getSupabaseBrowserClient: () => ({ rpc }) }))
beforeEach(() => { resetAllStorageCaches(false); rpc.mockReset() })
describe("team route decision", () => {
  it("fails a strict scoped read on temporary auth/RPC failure and retries instead of caching false", async () => {
    const error = { code: "PGRST301" }
    rpc.mockResolvedValueOnce({ data: null, error }).mockResolvedValueOnce({ data: false, error: null })
    await expect(usesTeamRoute("team-a", true)).rejects.toEqual(error)
    await expect(usesTeamRoute("team-a", true)).resolves.toBe(true)
    await expect(usesTeamRoute("team-a", true)).resolves.toBe(true)
    expect(rpc).toHaveBeenCalledTimes(2)
  })
  it("shares pending decisions and preserves legacy known-missing migration behavior", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST202" } })
    expect(await Promise.all([usesTeamRoute("legacy", true), usesTeamRoute("legacy", true)])).toEqual([false,false])
    expect(rpc).toHaveBeenCalledTimes(1)
  })
  it("preserves conservative legacy write fallback without poisoning subsequent reads", async () => {
    rpc.mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce({ data: false, error: null })
    await expect(usesTeamRoute("team-b")).resolves.toBe(false)
    await expect(usesTeamRoute("team-b", true)).resolves.toBe(true)
  })
  it("main makes no RPC and reset prevents a rejected old request from removing a new decision", async () => {
    await expect(usesTeamRoute("main", true)).resolves.toBe(false)
    expect(rpc).not.toHaveBeenCalled()
    let rejectOld!: (reason: unknown) => void
    const old = new Promise((_,reject) => {rejectOld=reject})
    rpc.mockReturnValueOnce(old).mockResolvedValueOnce({data:false,error:null})
    const earlier = usesTeamRoute("same-id",true)
    resetAllStorageCaches(false)
    await expect(usesTeamRoute("same-id",true)).resolves.toBe(true)
    rejectOld(new Error("stale"))
    await expect(earlier).rejects.toThrow("stale")
    await expect(usesTeamRoute("same-id",true)).resolves.toBe(true)
    expect(rpc).toHaveBeenCalledTimes(2)
  })
})
