"use client"

/**
 * Estaciones de trabajo guardadas en la cuenta (docs/424). Viven en `pos_data` como el horario
 * del personal (kind «config»), sin migración nueva: así las ve todo el equipo del negocio.
 *   negocio:            id `<negocio>::stations`
 *   espacio principal:  id `main:<cuenta>::stations` (el id de la tabla es único en toda la
 *                       base; «main::…» chocaría entre cuentas)
 * Las cambia el dueño del negocio (las políticas de `pos_data`); el equipo las lee.
 */

import { useCallback, useEffect, useState } from "react"
import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { EMPTY_STATIONS, normalizeStations, type StationsDoc } from "@/lib/stations"

const EVENT = "gm:stations-changed"
const cache = new Map<string, StationsDoc>()
const key = (businessId?: string | null) => (businessId && businessId !== "main" ? businessId : "main")

async function rowId(businessId?: string | null): Promise<{ id: string; business: string | null } | null> {
  const k = key(businessId)
  if (k !== "main") return { id: `${k}::stations`, business: k }
  const { data } = await getSupabaseBrowserClient().auth.getUser()
  return data.user ? { id: `main:${data.user.id}::stations`, business: null } : null
}

export async function loadStations(businessId?: string | null): Promise<StationsDoc> {
  const k = key(businessId)
  if (cache.has(k)) return cache.get(k)!
  let doc = EMPTY_STATIONS
  try {
    const row = await rowId(businessId)
    if (row) {
      const { data, error } = await getSupabaseBrowserClient().from("pos_data").select("data").eq("id", row.id).maybeSingle()
      if (!error) doc = normalizeStations(data?.data)
    }
  } catch {
    /* sin conexión: sin estaciones, como antes */
  }
  cache.set(k, doc)
  return doc
}

async function persist(doc: StationsDoc, businessId?: string | null): Promise<void> {
  const supabase = getSupabaseBrowserClient()
  const { data } = await supabase.auth.getUser()
  const row = await rowId(businessId)
  if (!data.user || !row) throw new Error("no-session")
  const { error } = await supabase.from("pos_data").upsert({
    id: row.id,
    kind: "config",
    business_id: row.business,
    owner_id: data.user.id,
    updated_at: new Date().toISOString(),
    data: doc as unknown as Record<string, unknown>,
  })
  if (error) throw error
}

export function useStations(businessId?: string | null): {
  stations: StationsDoc
  loaded: boolean
  save: (next: StationsDoc) => Promise<boolean>
} {
  const k = key(businessId)
  const [stations, setStations] = useState<StationsDoc>(() => cache.get(k) ?? EMPTY_STATIONS)
  const [loaded, setLoaded] = useState(cache.has(k))
  useEffect(() => {
    let alive = true
    loadStations(businessId).then((doc) => {
      if (!alive) return
      setStations(doc)
      setLoaded(true)
    })
    const onChange = (e: Event) => {
      const d = (e as CustomEvent<{ key: string; doc: StationsDoc }>).detail
      if (d.key === k) setStations(d.doc)
    }
    window.addEventListener(EVENT, onChange)
    return () => {
      alive = false
      window.removeEventListener(EVENT, onChange)
    }
  }, [businessId, k])
  const save = useCallback(
    async (next: StationsDoc) => {
      const previous = cache.get(k) ?? EMPTY_STATIONS
      const announce = (doc: StationsDoc) => {
        cache.set(k, doc)
        window.dispatchEvent(new CustomEvent(EVENT, { detail: { key: k, doc } }))
      }
      announce(next)
      try {
        await persist(next, businessId)
        return true
      } catch {
        announce(previous)
        return false
      }
    },
    [businessId, k],
  )
  return { stations, loaded, save }
}

/** Fresh result; never convert a failed network read into an empty stations report. */
export async function fetchStationsForReport(businessId: string): Promise<StationsDoc> {
  const row = await rowId(businessId)
  if (!row) throw new Error("no-session")
  const { data, error } = await getSupabaseBrowserClient().from("pos_data").select("data").eq("id", row.id).maybeSingle()
  if (error) throw error
  return normalizeStations(data?.data)
}
