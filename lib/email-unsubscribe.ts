/**
 * Link de "dejar de recibir estos correos" en un clic (ver docs/131) — sin tener que
 * iniciar sesión, pero sin que cualquiera pueda dar de baja a cualquier cuenta
 * adivinando un id: el link lleva el id de la cuenta + una firma HMAC-SHA256 hecha con
 * un secreto que solo conoce el servidor. Solo se importa desde rutas de servidor.
 *
 * Secreto: UNSUBSCRIBE_SECRET si existe; si no, CRON_SECRET; si no, la service role key
 * de Supabase (siempre presente en producción). Se firma con el primero que exista, pero se
 * acepta la firma de cualquiera de los tres (docs/390): así, agregar UNSUBSCRIBE_SECRET no
 * invalida los enlaces de correos ya enviados, que se firmaron con CRON_SECRET.
 */

import { createHmac, timingSafeEqual } from "crypto"

function secrets(): string[] {
  const list = [process.env.UNSUBSCRIBE_SECRET, process.env.CRON_SECRET, process.env.SUPABASE_SERVICE_ROLE_KEY].filter((s): s is string => Boolean(s))
  if (list.length === 0) throw new Error("No hay secreto configurado para firmar links de baja.")
  return list
}

function sign(accountId: string, secret = secrets()[0]): string {
  return createHmac("sha256", secret).update(`unsubscribe:${accountId}`).digest("base64url")
}

export function buildUnsubscribeUrl(accountId: string): string {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"
  return `${siteUrl}/api/email/unsubscribe?u=${encodeURIComponent(accountId)}&s=${sign(accountId)}`
}

export function verifyUnsubscribeSignature(accountId: string, signature: string): boolean {
  if (!accountId || !signature) return false
  const received = Buffer.from(signature)
  return secrets().some((secret) => {
    const expected = Buffer.from(sign(accountId, secret))
    return expected.length === received.length && timingSafeEqual(expected, received)
  })
}
