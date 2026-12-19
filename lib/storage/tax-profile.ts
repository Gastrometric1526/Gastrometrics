/**
 * Perfil fiscal de cada negocio (docs/435), en el mismo sitio que la marca de los PDF: en un
 * negocio, `Business.taxProfile` (jsonb, lo lee también su equipo al cobrar); en el espacio
 * principal (donde solo entra el dueño), los metadatos de la cuenta. Sin migración.
 */

import { useMemo, useSyncExternalStore } from "react"
import { getBusinessById, updateBusiness, useAllBusinesses } from "@/lib/storage/businesses"
import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { normalizeTaxProfile, type TaxProfile } from "@/lib/tax"

let mainProfile: TaxProfile | null = null
const listeners = new Set<() => void>()
const isMain = (businessId?: string | null) => !businessId || businessId === "main"

/** Lo llama auth-context con `user_metadata.tax_profile` de la sesión. */
export function setMainTaxProfile(value: unknown): void {
  mainProfile = normalizeTaxProfile(value)
  listeners.forEach((l) => l())
}

export function getTaxProfile(businessId?: string | null): TaxProfile | null {
  return isMain(businessId) ? mainProfile : normalizeTaxProfile(getBusinessById(businessId as string)?.taxProfile)
}

/** Perfil del negocio actual; se actualiza al guardarlo. null = sin configurar. */
export function useTaxProfile(businessId?: string | null): TaxProfile | null {
  const businesses = useAllBusinesses()
  const main = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => mainProfile,
    () => null,
  )
  const saved = isMain(businessId) ? undefined : businesses.find((b) => b.id === businessId)?.taxProfile
  const own = useMemo(() => normalizeTaxProfile(saved), [saved])
  return isMain(businessId) ? main : own
}

export async function saveTaxProfile(businessId: string | null | undefined, value: TaxProfile): Promise<boolean> {
  const profile = normalizeTaxProfile(value)
  if (!profile) return false
  if (isMain(businessId)) {
    const { error } = await getSupabaseBrowserClient().auth.updateUser({ data: { tax_profile: profile } })
    if (error) return false
    setMainTaxProfile(profile)
    return true
  }
  return updateBusiness(businessId as string, { taxProfile: profile })
}
