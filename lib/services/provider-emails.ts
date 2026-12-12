/**
 * Últimos envíos del proveedor de correo (Resend), para la Radiografía de /admin (docs/396).
 * El proveedor no filtra por destinatario: se leen los últimos 500 envíos y se guardan 5 minutos
 * por instancia. Si la llave no puede listar (llave «solo enviar») o falla, devuelve null y la
 * Radiografía muestra solo lo que registra la app.
 */
import { Resend } from "resend"
import type { ProviderEmail } from "@/lib/admin/account-emails"

type Row = { to: string[] | string; subject: string; created_at: string; last_event: string }
let cache: { at: number; rows: Row[] } | null = null
const TTL = 5 * 60 * 1000

async function recentRows(): Promise<Row[] | null> {
  if (!process.env.RESEND_API_KEY) return null
  if (cache && Date.now() - cache.at < TTL) return cache.rows
  try {
    const resend = new Resend(process.env.RESEND_API_KEY)
    const rows: (Row & { id: string })[] = []
    let after: string | undefined
    for (let page = 0; page < 5; page++) {
      const res = await resend.emails.list(after ? { limit: 100, after } : { limit: 100 })
      if (res.error || !res.data) break
      const pageRows = res.data.data as unknown as (Row & { id: string })[]
      rows.push(...pageRows)
      if (!res.data.has_more || pageRows.length === 0) break
      after = pageRows[pageRows.length - 1].id
    }
    if (rows.length === 0) return null
    cache = { at: Date.now(), rows }
    return rows
  } catch (error) {
    console.error("[provider-emails] No se pudo leer el proveedor:", error)
    return null
  }
}

/** Envíos a este correo dentro de los últimos 500 del proveedor (null = no se pudo leer). */
export async function providerEmailsFor(email: string | null | undefined): Promise<ProviderEmail[] | null> {
  if (!email) return []
  const rows = await recentRows()
  if (!rows) return null
  const wanted = email.trim().toLowerCase()
  return rows
    .filter((r) => (Array.isArray(r.to) ? r.to : [r.to]).some((to) => String(to).trim().toLowerCase() === wanted))
    .map((r) => ({ subject: r.subject, at: r.created_at, status: r.last_event }))
}
