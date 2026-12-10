"use client"

/** Guardado en el navegador y copia a la cuenta de la campaña de llegada (docs/383). */

import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { ACQUISITION_KEY, parseAcquisition, pickStoredAcquisition, sanitizeAcquisition, shouldAttachToAccount, type Acquisition } from "@/lib/acquisition"

export function readAcquisition(): Acquisition | null {
  try {
    return sanitizeAcquisition(JSON.parse(window.localStorage.getItem(ACQUISITION_KEY) || "null"))
  } catch {
    return null
  }
}

/** En cada visita: si el enlace trae campaña, se guarda (la primera gana durante 90 días). */
export function rememberAcquisition(search: string, pathname: string): void {
  const next = parseAcquisition(search, pathname)
  if (!next) return
  try {
    const chosen = pickStoredAcquisition(readAcquisition(), next)
    window.localStorage.setItem(ACQUISITION_KEY, JSON.stringify(chosen))
  } catch {
    /* sin almacenamiento: no se mide */
  }
}

let synced = false

/**
 * Cuentas creadas sin el formulario (entrar con Google): si la cuenta es de hoy y no tiene
 * campaña, se le copia la guardada. Solo lee la sesión local; no llama a nadie sin sesión.
 */
export async function syncAcquisitionToAccount(): Promise<void> {
  if (synced) return
  synced = true
  const stored = readAcquisition()
  if (!stored) return
  try {
    const supabase = getSupabaseBrowserClient()
    const { data } = await supabase.auth.getSession()
    const user = data.session?.user
    if (!user || !shouldAttachToAccount({ createdAt: user.created_at, existing: user.user_metadata?.acquisition })) return
    await supabase.auth.updateUser({ data: { acquisition: stored } })
  } catch {
    /* no es importante: se intenta en la próxima carga */
    synced = false
  }
}
