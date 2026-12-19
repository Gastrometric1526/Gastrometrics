/**
 * Canales de venta de cada negocio (docs/442), en el mismo sitio que el perfil fiscal: en un
 * negocio, `Business.channelProfile` (jsonb, lo lee también su equipo al cobrar); en el espacio
 * principal, los metadatos de la cuenta. Sin migración.
 */

import { useMemo, useSyncExternalStore } from "react"
import { updateBusiness, useAllBusinesses } from "@/lib/storage/businesses"
import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { normalizeChannelProfile, type ChannelProfile } from "@/lib/sales-channels"

let mainProfile: ChannelProfile | null = null
const listeners = new Set<() => void>()
const isMain = (businessId?: string | null) => !businessId || businessId === "main"

/** Lo llama auth-context con `user_metadata.sales_channels` de la sesión. */
export function setMainChannelProfile(value: unknown): void {
  mainProfile = normalizeChannelProfile(value)
  listeners.forEach((l) => l())
}

/** Canales del negocio actual; se actualizan al guardarlos. null = sin configurar. */
export function useChannelProfile(businessId?: string | null): ChannelProfile | null {
  const businesses = useAllBusinesses()
  const main = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => mainProfile,
    () => null,
  )
  const saved = isMain(businessId) ? undefined : businesses.find((b) => b.id === businessId)?.channelProfile
  const own = useMemo(() => normalizeChannelProfile(saved), [saved])
  return isMain(businessId) ? main : own
}

export async function saveChannelProfile(businessId: string | null | undefined, value: ChannelProfile): Promise<boolean> {
  const profile = normalizeChannelProfile(value)
  if (!profile) return false
  if (isMain(businessId)) {
    const { error } = await getSupabaseBrowserClient().auth.updateUser({ data: { sales_channels: profile } })
    if (error) return false
    setMainChannelProfile(profile)
    return true
  }
  return updateBusiness(businessId as string, { channelProfile: profile })
}
