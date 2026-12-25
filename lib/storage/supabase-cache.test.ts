import { describe, it, expect, vi, afterEach } from "vitest"
import { act, createElement } from "react"
import { createRoot } from "react-dom/client"
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function renderCacheHook<P, T>(hook: (props: P) => T, initialProps: P) {
  const node = document.createElement("div")
  document.body.appendChild(node)
  const root = createRoot(node)
  const result = { current: undefined as T | undefined }
  function Probe(props: { values: P }) { result.current = hook(props.values); return null }
  act(() => root.render(createElement(Probe, { values: initialProps })))
  return { result, rerender: (props: P) => act(() => root.render(createElement(Probe, { values: props }))), unmount: () => { act(() => root.unmount()); node.remove() } }
}
import { createBusinessScopedCache, resetAllStorageCaches } from "./supabase-cache"

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

describe("supabase-cache: carga que falla y cambio de cuenta", () => {
  afterEach(() => vi.useRealTimers())

  it("un error no deja la caché «cargada» vacía: se reintenta solo", async () => {
    vi.useFakeTimers()
    const cache = createBusinessScopedCache<number>()
    const fetcher = vi.fn().mockRejectedValueOnce(new Error("JWT expired")).mockResolvedValueOnce([1, 2])
    await cache.ensureLoaded("main", fetcher)
    expect(cache.isLoaded("main")).toBe(false)
    await vi.advanceTimersByTimeAsync(1000)
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(cache.isLoaded("main")).toBe(true)
    expect(cache.getSnapshot("main")).toEqual([1, 2])
  })

  it("reset sin consumidores no recarga nunca negocios históricos; carga de nuevo al pedirlos", async () => {
    const cache = createBusinessScopedCache<string>()
    let account = "cuenta-a"
    const fetcher = vi.fn(async () => [account])
    await cache.ensureLoaded("main", fetcher)
    await cache.ensureLoaded("old-business", fetcher)
    account = "cuenta-b"
    resetAllStorageCaches()
    expect(cache.getSnapshot("main")).toEqual([])
    expect(cache.isLoaded("old-business")).toBe(false)
    await Promise.resolve()
    expect(fetcher).toHaveBeenCalledTimes(2)
    await cache.ensureLoaded("main", fetcher)
    expect(cache.getSnapshot("main")).toEqual(["cuenta-b"])
    expect(cache.getSnapshot("old-business")).toEqual([])
  })

  it("reset con consumidores recarga solo sus scopes actuales, no un hook desmontado", async () => {
    const cache = createBusinessScopedCache<string>()
    let account = "a"
    const calls: string[] = []
    const hook = renderCacheHook(({ business }: { business: string }) => cache.useCached(business, async () => {
      calls.push(`${account}:${business}`)
      return [`${account}:${business}`]
    }), { business: "old" })
    await act(async () => { await Promise.resolve() })
    expect(hook.result.current).toEqual(["a:old"])
    hook.rerender({ business: "current" })
    await act(async () => { await Promise.resolve() })
    expect(hook.result.current).toEqual(["a:current"])
    account = "b"
    act(() => resetAllStorageCaches())
    expect(hook.result.current).toEqual([])
    await act(async () => { await Promise.resolve() })
    expect(hook.result.current).toEqual(["b:current"])
    expect(calls).toEqual(["a:old", "a:current", "b:current"])
    hook.unmount()
    resetAllStorageCaches()
    await Promise.resolve()
    expect(calls).toHaveLength(3)
  })

  it("logout borra datos activos sin hacer peticiones anónimas", async () => {
    const cache = createBusinessScopedCache<string>()
    const fetcher = vi.fn(async () => ["private"])
    const hook = renderCacheHook(() => cache.useCached("main", fetcher), null)
    await act(async () => { await Promise.resolve() })
    expect(hook.result.current).toEqual(["private"])
    act(() => resetAllStorageCaches(false))
    expect(hook.result.current).toEqual([])
    await Promise.resolve()
    expect(fetcher).toHaveBeenCalledTimes(1)
    hook.unmount()
  })

  it("disabled marketing consumer never fetches or exposes an existing snapshot; login enables and logout disables",async()=>{
    const cache=createBusinessScopedCache<string>()
    const fetcher=vi.fn(async()=>["account"])
    const hook=renderCacheHook(({enabled}:{enabled:boolean})=>cache.useCached("main",fetcher,enabled),{enabled:false})
    await act(async()=>{await Promise.resolve()})
    expect(fetcher).not.toHaveBeenCalled()
    act(()=>cache.setSnapshot("main",["prior"]))
    expect(hook.result.current).toEqual([])
    act(()=>resetAllStorageCaches(false))
    hook.rerender({enabled:true})
    await act(async()=>{await Promise.resolve()})
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(hook.result.current).toEqual(["account"])
    hook.rerender({enabled:false})
    expect(hook.result.current).toEqual([])
    act(()=>resetAllStorageCaches())
    await act(async()=>{await Promise.resolve()})
    expect(fetcher).toHaveBeenCalledTimes(1)
    hook.unmount()
  })

  it("una carga vieja que termina después del reinicio no pisa la nueva", async () => {
    const cache = createBusinessScopedCache<string>()
    const old = deferred<string[]>()
    const first = cache.ensureLoaded("biz", () => old.promise)
    await Promise.resolve() // confirm the first network request actually started
    resetAllStorageCaches()
    await cache.ensureLoaded("biz", async () => ["new-account"])
    old.resolve(["old-account"])
    await first
    expect(cache.getSnapshot("biz")).toEqual(["new-account"])
  })

  it("invalidate starts a genuinely newer request; inverted completion cannot overwrite it", async () => {
    const cache = createBusinessScopedCache<string>()
    const old = deferred<string[]>(), fresh = deferred<string[]>()
    const first = cache.ensureLoaded("biz", () => old.promise)
    await Promise.resolve()
    cache.invalidate("biz")
    const second = cache.ensureLoaded("biz", () => fresh.promise)
    expect(second).not.toBe(first)
    fresh.resolve(["correct"])
    await second
    old.resolve(["stale"])
    await first
    expect(cache.getSnapshot("biz")).toEqual(["correct"])
  })

  it("late network reads cannot overwrite local optimistic snapshots or mutations", async () => {
    const cache = createBusinessScopedCache<string>()
    for (const mutate of [() => cache.setSnapshot("biz", ["local"]), () => cache.mutateSnapshot("biz", () => ["local"])]) {
      cache.invalidate("biz")
      const old = deferred<string[]>()
      const first = cache.ensureLoaded("biz", () => old.promise)
      await Promise.resolve()
      mutate()
      old.resolve(["stale"])
      await first
      expect(cache.getSnapshot("biz")).toEqual(["local"])
      expect(cache.isLoaded("biz")).toBe(true)
    }
  })

  it("changed scope cancels stale retries; a different business remains independent", async () => {
    vi.useFakeTimers()
    const cache = createBusinessScopedCache<string>()
    const rejected = vi.fn().mockRejectedValue(new Error("offline"))
    await cache.ensureLoaded("a", rejected)
    const stable = cache.getSnapshot("b")
    cache.invalidate("a")
    await cache.ensureLoaded("a", async () => ["new"])
    await vi.advanceTimersByTimeAsync(10000)
    expect(rejected).toHaveBeenCalledTimes(1)
    expect(cache.getSnapshot("b")).toBe(stable)
    expect(cache.isLoaded("b")).toBe(false)
  })

  it("superseded failure doesn't alter loading state or schedule retries; failed refresh preserves accepted data", async () => {
    vi.useFakeTimers()
    const cache = createBusinessScopedCache<string>()
    const old = deferred<string[]>()
    const staleFetch = vi.fn(() => old.promise)
    const first = cache.ensureLoaded("main", staleFetch)
    await Promise.resolve()
    resetAllStorageCaches()
    await cache.ensureLoaded("main", async () => ["fresh"])
    old.reject(new Error("old JWT"))
    await first
    await vi.advanceTimersByTimeAsync(10000)
    expect(staleFetch).toHaveBeenCalledTimes(1)
    expect(cache.isLoaded("main")).toBe(true)
    cache.invalidate("main")
    await cache.ensureLoaded("main", async () => { throw new Error("offline") })
    expect(cache.getSnapshot("main")).toEqual(["fresh"])
    expect(cache.isLoaded("main")).toBe(false)
    resetAllStorageCaches(false)
  })

  it("refresh coalesces current requests without reviving an explicitly invalidated one", async () => {
    const cache = createBusinessScopedCache<string>()
    const pending = deferred<string[]>()
    const fetcher = vi.fn(() => pending.promise)
    const first = cache.refresh("main", fetcher)
    const second = cache.refresh("main", fetcher)
    expect(first).toBe(second)
    pending.resolve(["result"])
    await second
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
})

describe("supabase-cache: guardado que falla", () => {
  it("vuelve a lo que de verdad hay en la base y avisa con gm:save-failed", async () => {
    const cache = createBusinessScopedCache<string>()
    const server = ["a"]
    await cache.ensureLoaded("b1", async () => [...server])
    cache.setSnapshot("b1", ["a", "b-sin-guardar"])
    const seen: string[] = []
    const onFail = (e: Event) => seen.push((e as CustomEvent<{ module: string }>).detail.module)
    window.addEventListener("gm:save-failed", onFail)
    await cache.saveFailed("b1", "ingredients", new Error("P0001"))
    window.removeEventListener("gm:save-failed", onFail)
    expect(cache.getSnapshot("b1")).toEqual(["a"])
    expect(seen).toEqual(["ingredients"])
  })
})
