/**
 * Tasa de activación y tiempo a primer valor — pedido derivado de
 * referencia-estrategia-crecimiento-y-psicologia-del-usuario.md (docs/): sin esto no
 * hay forma de saber, con datos, qué porcentaje de cuentas nuevas llega a crear su
 * primera receta ni cuánto tardan, así que cualquier cambio de onboarding (ver docs/96)
 * es una apuesta a ciegas.
 *
 * Desde docs/451 «activada» es una sola cosa en todo /admin: tiene una receta propia con costo
 * mayor que 0 (antes aquí se leía el registro «receta creada», y la cifra no coincidía con el
 * embudo ni con la retención).
 *
 * docs/153: además, "Tiempo hasta el primer costo" (de la cuenta a su primera receta con
 * costo > 0, en tramos y con conversión a pago por tramo), ver lib/activation-metrics.ts.
 */

import { NextResponse } from "next/server"
import { hasAdminSession } from "@/lib/admin-auth"
import { getSupabaseAdminClient } from "@/lib/supabase/admin"
import { loadExternalMetricAccounts } from "@/lib/admin-metric-accounts"
import { median, summarizeTimeToFirstCost } from "@/lib/activation-metrics"

// Lee la sesión en cada llamada (docs/386): nunca se arma de antemano en el build.
export const dynamic = "force-dynamic"

export async function GET() {
  if (!(await hasAdminSession())) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 })
  }

  try {
    const admin = getSupabaseAdminClient()

    // Alta, pago y primer costo de cada cuenta (docs/153: Tiempo hasta el primer costo).
    const allUsers = await loadExternalMetricAccounts(admin)

    const hoursToActivation: number[] = []
    const accounts = allUsers
      .map((u) => {
        const firstRecipeAt = u.firstCostAt
        const hours = firstRecipeAt
          ? (new Date(firstRecipeAt).getTime() - new Date(u.createdAt).getTime()) / (1000 * 60 * 60)
          : null
        if (hours !== null && hours >= 0) hoursToActivation.push(hours)
        return { email: u.email, createdAt: u.createdAt, emailConfirmed: u.emailConfirmed, firstRecipeAt, hoursToActivation: hours }
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())

    const totalAccounts = allUsers.length
    // Activada = primera receta propia con costo (docs/451): la misma definición en todo /admin.
    const activatedAccounts = allUsers.filter((u) => u.firstCostAt).length

    return NextResponse.json({
      totalAccounts,
      activatedAccounts,
      activationRatePercent: totalAccounts > 0 ? Math.round((activatedAccounts / totalAccounts) * 1000) / 10 : 0,
      medianHoursToActivation: median(hoursToActivation),
      timeToFirstCost: summarizeTimeToFirstCost(allUsers),
      recentAccounts: accounts.slice(0, 25),
    })
  } catch (error) {
    console.error("[api/admin/activation] Error calculando activación:", error)
    return NextResponse.json({ error: "No se pudo calcular la activación." }, { status: 500 })
  }
}
