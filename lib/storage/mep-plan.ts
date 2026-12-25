"use client"

/**
 * Plan de la Mise en Place guardado en la cuenta (docs/431), como las estaciones: una fila de
 * `pos_data` (kind «config») que ve todo el equipo del negocio.
 *   negocio:            id `<negocio>::mep`
 *   espacio principal:  id `main:<cuenta>::mep`
 * Lo cambia el dueño y quien tenga la función «MEP» (migración 0050). Antes de guardar se vuelve
 * a leer la fila y el cambio se aplica encima, para no borrar lo que otra persona acaba de hacer.
 */

import { useCallback, useEffect, useState } from "react"
import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { toIsoDate } from "@/lib/date-format"
import { EMPTY_MEP_DOC, normalizeMepDoc, type MepDoc } from "@/lib/mep-plan"

const cache = new Map<string, MepDoc>()

async function rowFor(k: string): Promise<{ id: string; business: string | null; userId: string }> {
  const { data } = await getSupabaseBrowserClient().auth.getUser()
  if (!data.user) throw new Error("no-session")
  return k === "main" ? { id: `main:${data.user.id}::mep`, business: null, userId: data.user.id } : { id: `${k}::mep`, business: k, userId: data.user.id }
}

async function fetchDoc(id: string): Promise<MepDoc> {
  const { data, error } = await getSupabaseBrowserClient().from("pos_data").select("data").eq("id", id).maybeSingle()
  if (error) throw error
  return normalizeMepDoc(data?.data, toIsoDate(new Date()))
}

export function useMepPlan(businessId?: string | null): {
  doc: MepDoc
  /** Verified only after a successful scoped read; never infer empty on error/cache. */
  loadedFor: {userId:string; key:string}|null
  /** Aplica un cambio y lo guarda. `false` si no se pudo: la pantalla vuelve a como estaba. */
  update: (change: (doc: MepDoc) => MepDoc) => Promise<boolean>
} {
  const k = businessId && businessId !== "main" ? businessId : "main"
  const [doc, setDoc] = useState<MepDoc>(() => cache.get(k) ?? EMPTY_MEP_DOC)
  const [loadedFor,setLoadedFor]=useState<{userId:string;key:string}|null>(null)

  useEffect(() => {
    let alive = true
    setLoadedFor(null)
    setDoc(cache.get(k) ?? EMPTY_MEP_DOC)
    rowFor(k)
      .then(async(row) => {
        const next=await fetchDoc(row.id)
        const {data,error}=await getSupabaseBrowserClient().auth.getSession()
        if(!alive||error||data.session?.user.id!==row.userId)return
        cache.set(k,next)
        setDoc(next)
        setLoadedFor({userId:row.userId,key:k})
      })
      .catch(() => {
        /* sin conexión: la MEP completa del menú, como antes */
      })
    return () => {
      alive = false
    }
  }, [k])

  const update = useCallback(
    async (change: (doc: MepDoc) => MepDoc) => {
      const previous = cache.get(k) ?? EMPTY_MEP_DOC
      const show = (next: MepDoc) => {
        cache.set(k, next)
        setDoc(next)
      }
      show(change(previous))
      try {
        const row = await rowFor(k)
        const next = change(await fetchDoc(row.id))
        const { error } = await getSupabaseBrowserClient().from("pos_data").upsert({
          id: row.id,
          kind: "config",
          business_id: row.business,
          owner_id: row.userId,
          updated_at: new Date().toISOString(),
          data: next as unknown as Record<string, unknown>,
        })
        if (error) throw error
        show(next)
        return true
      } catch {
        show(previous)
        return false
      }
    },
    [k],
  )
  return { doc, update, loadedFor }
}
