"use client"

/**
 * El salto del tutorial también se guarda en la cuenta (`user_metadata.gm_journey_skip`,
 * docs/380), igual que lo apagado de las invitaciones (docs/367): así vale en el celular, en la
 * computadora y en la app instalada, no solo en el navegador donde se tocó «Saltar».
 */

import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import type { AccountSkip } from "@/lib/journey"

export const ACCOUNT_SKIP_KEY = "gm_journey_skip"

export async function saveAccountSkip(value: AccountSkip): Promise<void> {
  try {
    await getSupabaseBrowserClient().auth.updateUser({ data: { [ACCOUNT_SKIP_KEY]: value } })
  } catch {
    /* sin conexión: queda en este aparato */
  }
}
