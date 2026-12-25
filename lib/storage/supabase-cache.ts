/**
 * Caché reactiva compartida por los módulos de lib/storage/*.ts que ya migraron a
 * Supabase (ver docs/52). Existe para resolver un problema concreto: casi toda la app
 * llama a getIngredients(businessId)/getRecipes(businessId)/etc. de forma SÍNCRONA
 * durante el render (dentro de useMemo), en ~20 pantallas — convertir cada una de esas
 * pantallas a async (useState + useEffect + loading state) habría sido un refactor
 * enorme y riesgoso para hacerlo de una sola vez en una sesión.
 *
 * En su lugar: cada módulo (ingredients.ts, recipes.ts, ...) mantiene una instancia de
 * esta caché. getXxx(businessId) sigue siendo síncrona (lee lo que ya está en memoria —
 * `[]` antes de la primera carga, igual que localStorage vacío antes). useXxx(businessId)
 * es un hook nuevo que dispara la carga real desde Supabase la primera vez que se usa
 * ese businessId, y usa useSyncExternalStore para que el componente se re-renderice
 * solo cuando la caché de ESE businessId cambie — sin tener que envolver cada pantalla
 * en su propio useEffect/useState. Las escrituras (saveXxx/addXxx/...) actualizan la
 * caché de inmediato (optimista) y en paralelo escriben a Supabase — mismo patrón de
 * "la UI no espera a la red" que ya tenía localStorage, ahora con persistencia real.
 */

import { useCallback, useEffect, useSyncExternalStore } from "react"

// BUG REAL CORREGIDO (docs/229, «entró y la app estaba vacía; al recargar ya funcionaba»):
// 1. Si la primera carga fallaba (token vencido al volver tras horas, corte de red), el
//    fetcher devolvía [] y la caché lo marcaba como «cargado»: la pantalla quedaba vacía
//    hasta recargar. Ahora un error NO marca cargado y se reintenta solo (1 s, 3 s, 8 s).
// 2. La caché nunca se limpiaba al iniciar o cerrar sesión: lo que se cargó sin sesión
//    (RLS devuelve [] sin error) o con otra cuenta en la misma pestaña se quedaba. Ahora
//    auth-context llama a resetAllStorageCaches() cuando cambia la cuenta, y cada caché
//    vuelve a cargar lo que las pantallas montadas estaban mirando.
const registry = new Set<{ reset: (reloadActive?: boolean) => void }>()

/** Vacía todas las cachés y recarga lo que estaba en uso (cambio de cuenta o de sesión). */
export function resetAllStorageCaches(reloadActive = true): void {
  registry.forEach((c) => c.reset(reloadActive))
}

/** Algo más que se limpia al cambiar de cuenta (p. ej. quién ve costos, lib/storage/team-data.ts). */
export function onStorageReset(reset: () => void): void {
  registry.add({ reset })
}

const RETRY_DELAYS_MS = [1000, 3000, 8000]

/** Evento de un guardado rechazado por la base (docs/387). */
export const SAVE_FAILED_EVENT = "gm:save-failed"

export function createBusinessScopedCache<T>() {
  const cache = new Map<string, T[]>()
  const loaded = new Set<string>()
  const inFlight = new Map<string, Promise<void>>()
  const listeners = new Set<() => void>()
  const scopedListeners = new Map<string, Set<() => void>>()
  const activeScopes = new Map<string, number>()
  const revisions = new Map<string, number>()
  // Último fetcher pedido por cada key: para recargar después de un reset o un error.
  const fetchers = new Map<string, () => Promise<T[]>>()
  const retryTimers = new Map<string, ReturnType<typeof setTimeout>>()
  // Cuenta de reinicios: una carga que empezó antes de un reset no pisa la nueva.
  let generation = 0
  // BUG REAL CORREGIDO (ver docs/55): useCached() le pasaba a useSyncExternalStore un
  // getSnapshot que, mientras la caché de ese businessId todavía estuviera fría, devolvía
  // `?? []` — un array literal NUEVO en cada llamada. useSyncExternalStore compara
  // snapshots por referencia (Object.is), así que cada render veía un snapshot
  // "distinto" aunque los datos siguieran siendo "vacío", entraba en re-render
  // inmediato, volvía a llamar a getSnapshot, veía OTRO array nuevo... bucle infinito
  // real ("Maximum update depth exceeded") en cualquier pantalla que montara con un
  // businessId que la caché nunca hubiera cargado — reproducido en vivo entrando
  // directo a /business/[id] con la sesión recién iniciada, antes de que cualquier otra
  // pantalla hubiera precalentado la caché de negocios. Una única referencia vacía
  // estable por instancia de caché rompe el bucle: sigue siendo "[]" para quien lo lee,
  // pero la MISMA referencia en cada llamada mientras no haya datos reales.
  const EMPTY: T[] = []

  function keyFor(businessId?: string | null): string {
    return businessId || "main"
  }

  function notify(key?: string): void {
    listeners.forEach(listener => listener())
    if (key === undefined) scopedListeners.forEach(set => set.forEach(listener => listener()))
    else scopedListeners.get(key)?.forEach(listener => listener())
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }

  function subscribeScope(key: string, listener: () => void): () => void {
    const set = scopedListeners.get(key) ?? new Set<() => void>()
    scopedListeners.set(key, set)
    set.add(listener)
    return () => {
      set.delete(listener)
      if (!set.size && scopedListeners.get(key) === set) scopedListeners.delete(key)
    }
  }

  function getSnapshot(businessId?: string | null): T[] {
    return cache.get(keyFor(businessId)) ?? EMPTY
  }

  function isLoaded(businessId?: string | null): boolean {
    return loaded.has(keyFor(businessId))
  }

  function clearRetry(key: string) {
    clearTimeout(retryTimers.get(key))
    retryTimers.delete(key)
  }

  /** A mutation or explicit invalidation supersedes any read already in flight for this key. */
  function supersede(key: string) {
    revisions.set(key, (revisions.get(key) ?? 0) + 1)
    inFlight.delete(key)
    clearRetry(key)
  }

  function commit(key: string, items: T[]): void {
    cache.set(key, items)
    loaded.add(key)
    notify(key)
  }

  function setSnapshot(businessId: string | null | undefined, items: T[]): void {
    const key = keyFor(businessId)
    supersede(key)
    commit(key, items)
  }

  /** Actualización optimista: cambia la caché al instante, sin esperar a Supabase. */
  function mutateSnapshot(businessId: string | null | undefined, updater: (current: T[]) => T[]): T[] {
    const key = keyFor(businessId)
    const next = updater(cache.get(key) ?? [])
    supersede(key)
    commit(key, next)
    return next
  }

  function ensureLoaded(
    businessId: string | null | undefined,
    fetcher: () => Promise<T[]>,
    attempt = 0,
  ): Promise<void> {
    const key = keyFor(businessId)
    fetchers.set(key, fetcher)
    if (loaded.has(key)) return Promise.resolve()
    const existing = inFlight.get(key)
    if (existing) return existing
    clearRetry(key)

    const startedAt = generation
    const revision = revisions.get(key) ?? 0
    const valid = () => startedAt === generation && revision === (revisions.get(key) ?? 0)
    const promise = Promise.resolve()
      .then(async () => {
        // If a reset/invalidation happened before the microtask started, don't make a
        // request at all; the old session may already have been replaced.
        if (!valid()) return
        const items = await fetcher()
        if (!valid()) return
        commit(key, items)
      })
      .catch((error) => {
        if (!valid()) return
        console.error("[storage] Error cargando datos de Supabase:", error)
        if (attempt >= RETRY_DELAYS_MS.length) return
        // Preserve the last accepted snapshot (if any), but never mark a failed read loaded.
        retryTimers.set(key, setTimeout(() => {
          retryTimers.delete(key)
          const latest = fetchers.get(key)
          if (valid() && latest && !loaded.has(key)) void ensureLoaded(businessId, latest, attempt + 1)
        }, RETRY_DELAYS_MS[attempt]))
      })
      .finally(() => {
        if (inFlight.get(key) === promise) inFlight.delete(key)
      })

    inFlight.set(key, promise)
    return promise
  }

  /** Fuerza una recarga real; no comparte una lectura que acaba de declararse obsoleta. */
  function invalidate(businessId: string | null | undefined): void {
    const key = keyFor(businessId)
    supersede(key)
    loaded.delete(key)
    notify(key)
  }

  /** Refresh coalesces only an already-running, still-valid request for this scope. */
  function refresh(businessId: string | null | undefined, fetcher: () => Promise<T[]>): Promise<void> {
    const existing = inFlight.get(keyFor(businessId))
    if (existing) return existing
    invalidate(businessId)
    return ensureLoaded(businessId, fetcher)
  }

  /**
   * Un guardado que la base rechazó (docs/387): la caché ya mostraba el cambio (optimista), así
   * que se vuelve a leer lo que de verdad quedó guardado y se avisa con `gm:save-failed`
   * (components/save-failure-notice.tsx muestra el mensaje traducido). Nunca lanza.
   */
  async function saveFailed(businessId: string | null | undefined, module: string, error: unknown): Promise<void> {
    console.error(`[storage] No se pudo guardar (${module}):`, error)
    if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(SAVE_FAILED_EVENT, { detail: { module } }))
    const key = keyFor(businessId)
    const fetcher = fetchers.get(key)
    if (!fetcher) return
    invalidate(businessId)
    await ensureLoaded(businessId, fetcher).catch(() => undefined)
  }

  function reset(reloadActive = true): void {
    generation++
    retryTimers.forEach(t => clearTimeout(t))
    retryTimers.clear()
    inFlight.clear()
    cache.clear()
    loaded.clear()
    revisions.clear()
    // Never replay historical/prewarmed business scopes from an earlier account. Only
    // mounted consumers need reloading; ordinary imperative callers load on demand.
    for (const key of fetchers.keys()) if (!activeScopes.has(key)) fetchers.delete(key)
    notify()
    if (reloadActive) {
      for (const [key, fetcher] of fetchers) {
        if (activeScopes.has(key)) void ensureLoaded(key === "main" ? null : key, fetcher)
      }
    }
  }
  registry.add({ reset })

  function useCached(businessId: string | null | undefined, fetcher: () => Promise<T[]>, enabled = true): T[] {
    const key = keyFor(businessId)
    useEffect(() => {
      // Global layout consumers (marketing, login) must not read private
      // workspace data before an authenticated account is established.
      if (!enabled) return
      activeScopes.set(key, (activeScopes.get(key) ?? 0) + 1)
      void ensureLoaded(businessId, fetcher)
      return () => {
        const remaining = (activeScopes.get(key) ?? 1) - 1
        if (remaining > 0) activeScopes.set(key, remaining)
        else activeScopes.delete(key)
      }
      // Solo depende de la key real del negocio — el fetcher es una función pura de
      // businessId en los usos reales; no provocar cargas por funciones inline.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key, enabled])
    const subscribeKey = useCallback((listener: () => void) => enabled ? subscribeScope(key, listener) : () => {}, [key, enabled])
    return useSyncExternalStore(subscribeKey, () => enabled ? getSnapshot(businessId) : EMPTY, () => EMPTY)
  }

  function useLoaded(businessId: string | null | undefined): boolean {
    const key = keyFor(businessId)
    const subscribeKey = useCallback((listener: () => void) => subscribeScope(key, listener), [key])
    return useSyncExternalStore(subscribeKey, () => isLoaded(businessId), () => false)
  }

  return { getSnapshot, setSnapshot, mutateSnapshot, ensureLoaded, refresh, invalidate, isLoaded, useCached, useLoaded, subscribe, saveFailed }
}
