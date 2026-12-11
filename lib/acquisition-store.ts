"use client"

/** Guardado en el navegador y copia a la cuenta de la campaña de llegada (docs/383). */

import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { ACQUISITION_KEY, freshAcquisition, parseAcquisition, pickStoredAcquisition, sanitizeAcquisition, shouldAttachToAccount, type Acquisition } from "@/lib/acquisition"

export function readAcquisition(): Acquisition | null {
  try {
    // Vencida (más de 90 días) no cuenta: ni al registrarse ni al entrar con Google.
    return freshAcquisition(sanitizeAcquisition(JSON.parse(window.localStorage.getItem(ACQUISITION_KEY) || "null")))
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
    // (readAcquisition ya descarta la vencida, así que la nueva la reemplaza.)
    window.localStorage.setItem(ACQUISITION_KEY, JSON.stringify(chosen))
  } catch {
    /* sin almacenamiento: no se mide */
  }
}

let synced = false

/**
 * Cuentas creadas sin el formulario (entrar con Google): si la cuenta es de hoy y no tiene
 * campaña, se le copia la guardada. Solo lee la sesión local; no llama a nadie sin sesión.
 * Se da por hecha solo con sesión y sin error (docs/384): antes quedaba marcada aunque
 * todavía no hubiera sesión o el servidor respondiera con error, y no se reintentaba.
 */
export async function syncAcquisitionToAccount(): Promise<void> {
  if (synced) return
  const stored = readAcquisition()
  if (!stored) return
  try {
    const supabase = getSupabaseBrowserClient()
    const { data } = await supabase.auth.getSession()
    const user = data.session?.user
    if (!user) return // sin sesión todavía: se intenta en la próxima carga
    if (!shouldAttachToAccount({ createdAt: user.created_at, existing: user.user_metadata?.acquisition })) {
      synced = true
      return
    }
    const { error } = await supabase.auth.updateUser({ data: { acquisition: stored } })
    if (!error) synced = true
  } catch {
    /* no es importante: se intenta en la próxima carga */
  }
}
