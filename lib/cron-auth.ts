/**
 * Quién puede llamar a las rutas /api/cron/* (docs/154).
 *
 * - Con CRON_SECRET configurada (lo recomendado): solo quien manda
 *   `Authorization: Bearer <CRON_SECRET>`, que Vercel Cron agrega solo en cada ejecución.
 * - Sin CRON_SECRET, en producción: cerrado (docs/387). Antes se aceptaba el user-agent
 *   "vercel-cron", que cualquiera puede imitar. CRON_SECRET está puesta en Vercel desde
 *   docs/154; si faltara, /admin → Sistema → Salud lo marca y las tareas quedan «atrasadas».
 *   Los modos de prueba siguen pidiendo sesión de /admin.
 * - En desarrollo: libre, como siempre (los modos de prueba no mandan nada).
 */

import { hasAdminSession, safeEqual } from "@/lib/admin-auth"

export async function isAuthorizedCronRequest(request: Request, { dryRun = false } = {}): Promise<boolean> {
  const secret = process.env.CRON_SECRET
  if (secret) {
    const header = request.headers.get("authorization") ?? ""
    if (safeEqual(header, `Bearer ${secret}`)) return true
    return dryRun && (await hasAdminSession())
  }
  if (process.env.NODE_ENV !== "production") return true
  return dryRun && (await hasAdminSession())
}
