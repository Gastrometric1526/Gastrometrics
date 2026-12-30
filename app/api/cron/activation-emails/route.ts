/**
 * Cron diario (Vercel Cron, ver vercel.json) que dispara los 3 correos de activación
 * por comportamiento pedidos en la crítica externa (docs/98, Parte 4.1 punto 7):
 *
 * 1. Recordatorio de primera receta — cuenta creada hace 3 días, todavía sin ninguna
 *    receta creada (activity_log: module="recetas", action="created").
 * 2. Chequeo de margen a los 7 días — cuenta creada hace 7 días, con al menos una
 *    receta creada (si a los 7 días no tiene ninguna receta, ya recibió el
 *    recordatorio del punto 1 — no tiene sentido "tu margen" sin ninguna receta).
 * 3. Refuerzo tras la primera venta — la primera fila de activity_log con
 *    module="estadisticas", action="imported" (ver components/manual-sales-entry-dialog.tsx)
 *    de esa cuenta ocurrió en las últimas 48 horas.
 *
 * Desde docs/133 los 4 correos de activación solo salen a cuentas con la casilla
 * «Novedades y recordatorios» activa (profiles.product_updates_opt_in, chequeado en
 * lib/services/notify-activation.ts antes de reservar el envío).
 *
 * Cada envío es idempotente por cuenta vía activation_emails_sent (unique
 * account_id+email_type, ver supabase/migrations/0020) — correr este cron más de una
 * vez el mismo día, o que Vercel reintente una ejecución, nunca duplica un correo.
 *
 * Mismo patrón de autenticación que app/api/cron/keep-alive/route.ts (CRON_SECRET,
 * validado solo si está configurada) y mismo patrón de paginación de listUsers() que
 * app/api/admin/accounts/route.ts.
 *
 * También corre acá (no en su propio cron) el recordatorio de vencimiento de plan
 * asignado a mano desde /admin (runPlanExpiryReminders(), ver
 * lib/services/notify-plan-expiry.ts) — Vercel Hobby (el plan real de este proyecto)
 * tiene un tope duro de 2 cron jobs y vercel.json ya usa las dos entradas disponibles,
 * así que ese chequeo se suma a este cron diario en vez de pedir una entrada nueva.
 *
 * 4. Encuesta de experiencia a las 4 horas de uso REAL (docs/117) —
 *    user_presence.total_active_seconds ≥ 14400 (tiempo activo real acumulado, ver
 *    supabase/migrations/0016_presence_time_tracking.sql, NO tiempo desde el
 *    registro). Misma idempotencia por activation_emails_sent que los otros 3.
 *
 * También corre acá, mismo motivo que el punto de vencimiento de plan de arriba
 * (Vercel Hobby, tope de 2 cron jobs), la purga real de cuentas que ya cumplieron los
 * 30 días de gracia tras pedir su eliminación (runAccountDeletionPurge(), ver
 * lib/services/purge-deleted-accounts.ts y docs/118).
 *
 * También corre acá (mismo motivo) el sistema de recordatorios / re-enganche de
 * docs/131 (runReengagementReminders(), ver lib/services/notify-reengagement.ts): un
 * correo según lo último que hizo cada cuenta que tenga activada la casilla de recibir
 * información. Con ?reengagementDryRun=1 no manda nada y devuelve qué se mandaría.
 *
 * docs/142: primero corre el resumen diario de cuentas nuevas al dueño
 * (sendDailySignupDigest, red de seguridad del aviso inmediato; ?digestDryRun=1 solo
 * cuenta, sin mandar). Cada paso corre aislado en su propio try: antes, un error en
 * cualquier paso cancelaba todos los siguientes (recordatorios incluidos).
 *
 * docs/144: los correos de valor (runEngagementEmails: resumen semanal, stock bajo,
 * margen, logros, invitación sin aceptar, negocio vacío, funciones sin usar) corren
 * antes de los recordatorios. ?engagementDryRun=1 muestra qué se mandaría.
 */

import { CRON_EVENT_PREFIX, latestCronRuns, recordCronRun } from "@/lib/services/cron-runs"
import { DAILY_STEP_KEYS as STEP_KEYS, mergeRetryFailures, parseRetrySteps, type DailyStepKey } from "@/lib/cron-jobs"
import { claimCronLock, releaseCronLock, supabaseLockClient } from "@/lib/services/cron-lock"
import { watchOtherCrons } from "@/lib/services/cron-watch"
import { purgeResolvedRecoveryRequests } from "@/lib/services/recovery-purge"
import { pruneDurableRateLimits } from "@/lib/durable-rate-limit"
import { runFounderCheckins } from "@/lib/services/founder-checkin"
import { founderDeliveryAudit } from "@/lib/services/founder-delivery-audit"
import { pruneStripeEvents } from "@/lib/stripe/event-dedupe"
import { NextResponse } from "next/server"
import { isAuthorizedCronRequest } from "@/lib/cron-auth"
import { getSupabaseAdminClient } from "@/lib/supabase/admin"
import {
  sendFirstRecipeReminder,
  sendDay7MarginCheckin,
  sendFirstSaleReinforcement,
  sendFourHourExperienceSurvey,
} from "@/lib/services/notify-activation"
import { runPlanExpiryReminders, runExpiredPlanDowngrades } from "@/lib/services/notify-plan-expiry"
import { runAccountDeletionPurge } from "@/lib/services/purge-deleted-accounts"
import { runReengagementReminders, fetchAllPages } from "@/lib/services/notify-reengagement"
import { sendDailySignupDigest } from "@/lib/services/notify-signup"
import { runEngagementEmails } from "@/lib/services/notify-engagement"
import { runFounderPricing, runFounderSeatReviews, runPendingFounderGrants } from "@/lib/services/founder-grant"
import { runScheduledRenewalChecks } from "@/lib/services/scheduled-renewal"
import { runReferralChecks } from "@/lib/services/referrals"
import { autoCloseStale } from "@/lib/services/support"
import { withEmailBudget } from "@/lib/services/send-email"
import { emailRunCap, stepCapWithinRun } from "@/lib/email-step-caps"
import { createRunClock, type RunClock } from "@/lib/cron-time-budget"
import { hondurasTime, sendOwnerNotification } from "@/lib/services/notify-owner"

// Muchos correos en serie con pausa entre envíos (lib/services/send-email.ts): se pide
// el máximo de Vercel Hobby para que la ejecución no se corte a la mitad.
export const maxDuration = 300

const FOUR_HOURS_IN_SECONDS = 4 * 60 * 60

const DAY_MS = 24 * 60 * 60 * 1000

function isWithinWindow(dateIso: string, minDaysAgo: number, maxDaysAgo: number): boolean {
  const ageMs = Date.now() - new Date(dateIso).getTime()
  return ageMs >= minDaysAgo * DAY_MS && ageMs < maxDaysAgo * DAY_MS
}

/**
 * Estado de una corrida (docs/377): reloj contra el corte de Vercel (punto L) y correos ya
 * mandados contra el tope de toda la corrida (punto I).
 */
interface RunState {
  clock: RunClock
  runCap: number
  sent: number
}

// 300 s de Vercel (Fluid compute, gratis en Hobby) menos margen para que el paso que esté corriendo
// termine y se registre la corrida. Con 60 s se saltaban los últimos pasos cada día (docs/390).
const RUN_TIME_BUDGET_MS = 240_000

/** Pasos de la corrida, con el mismo nombre que se registra en «fail:…» (docs/391: se reintentan sueltos). */
type StepKey = DailyStepKey

/** Pasos que fallaron en la última corrida registrada. */
async function lastFailedSteps(): Promise<string[]> {
  try {
    const { data } = await getSupabaseAdminClient()
      .from("product_events")
      .select("event_name, created_at")
      .like("event_name", `${CRON_EVENT_PREFIX}activation-emails:%`)
      .order("created_at", { ascending: false })
      .limit(1)
    return latestCronRuns((data ?? []) as { event_name: string; created_at: string }[], ["activation-emails"])[0]?.failedSteps ?? []
  } catch {
    return []
  }
}

/** Corre un paso del cron sin dejar que su error cancele los demás. Sin tiempo, se salta. */
async function step<T>(run: RunState, name: string, fn: () => Promise<T>): Promise<T | { error: string }> {
  if (!run.clock.hasTime()) {
    console.error(`[api/cron/activation-emails] Sin tiempo (${Math.round(run.clock.elapsedMs() / 1000)} s): se salta "${name}" hoy.`)
    return { error: `Sin tiempo para ${name}; corre mañana.` }
  }
  try {
    return await fn()
  } catch (error) {
    console.error(`[api/cron/activation-emails] Error en "${name}":`, error)
    return { error: `Error en ${name}.` }
  }
}

/** Un paso que manda correos a personas: con tope (docs/355, lib/email-step-caps.ts), y aviso al dueño si lo alcanza. */
async function cappedStep<T>(run: RunState, name: string, fn: () => Promise<T>): Promise<T | { error: string }> {
  return step(run, name, async () => {
    const { result, budget } = await withEmailBudget(name, stepCapWithinRun(name, run.sent, run.runCap), fn)
    run.sent += budget.sent
    if (budget.held > 0) {
      const runFull = run.sent >= run.runCap
      // Fuera del tope (ya terminó withEmailBudget): este aviso siempre sale.
      await sendOwnerNotification({
        topic: "system",
        subject: `Tarea diaria: se detuvieron correos en «${name}»`,
        rows: [
          ["Paso", name],
          ["Mandados", String(budget.sent)],
          ["Retenidos (no se mandaron)", String(budget.held)],
          ["Tope", String(budget.max)],
          ["Correos de toda la corrida", `${run.sent} de ${run.runCap}`],
          ["Hora", hondurasTime()],
        ],
        footnote: runFull
          ? "Se llegó al tope de toda la corrida (EMAIL_RUN_CAP), que deja lugar en el plan gratis de Resend para las confirmaciones de cuenta y de contraseña. Los retenidos salen otro día si les sigue tocando."
          : "Más correos de lo normal en un paso suele ser un error. Revisa ese paso antes de subir el tope (EMAIL_STEP_CAP).",
        label: "tope de correos de la tarea diaria",
        url: "/admin?tab=sistema&sub=salud",
      }).catch((error) => console.error("[api/cron/activation-emails] No se pudo avisar del tope de correos:", error))
      throw new Error(`Tope de correos alcanzado en ${name}: ${budget.held} retenidos.`)
    }
    return result
  })
}

/** Un envío por cuenta: el error de una cuenta no corta el lote. */
async function sendEach(ids: string[], send: (id: string) => Promise<unknown>, name: string): Promise<number> {
  let count = 0
  for (const id of ids) {
    try {
      await send(id)
      count++
    } catch (error) {
      console.error(`[api/cron/activation-emails] Error en "${name}" para ${id}:`, error)
    }
  }
  return count
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const dryRun = ["reengagementDryRun", "engagementDryRun", "digestDryRun", "checkinDryRun", "checkinAudit"].some((k) => params.get(k) === "1")
  if (!(await isAuthorizedCronRequest(request, { dryRun }))) {
    return NextResponse.json({ ok: false, error: "No autorizado." }, { status: 401 })
  }
  const run: RunState = { clock: createRunClock(RUN_TIME_BUDGET_MS), runCap: emailRunCap(), sent: 0 }
  // Reintento de pasos sueltos (docs/391): ?steps=founderSeats,engagement corre solo esos.
  const retry = parseRetrySteps(params.get("steps"), STEP_KEYS)
  const want = (key: StepKey) => retry === null || retry.includes(key)

  // Modo de prueba: solo calcula a quién le tocaría qué recordatorio, sin mandar nada
  // ni correr el resto del cron. Con CRON_SECRET o sesión de /admin (lib/cron-auth.ts).
  if (params.get("reengagementDryRun") === "1") {
    try {
      return NextResponse.json({ ok: true, reengagement: await runReengagementReminders({ dryRun: true }) })
    } catch (error) {
      console.error("[api/cron/activation-emails] Error en dry run de recordatorios:", error)
      return NextResponse.json({ ok: false, error: "Error calculando recordatorios." }, { status: 500 })
    }
  }
  if (params.get("checkinAudit") === "1") {
    return NextResponse.json({ ok: true, founderDelivery: await founderDeliveryAudit() }, { headers: { "Cache-Control": "no-store" } })
  }
  // Modo de prueba de los correos de valor (docs/144): qué recibiría cada cuenta, sin mandar.
  if (params.get("engagementDryRun") === "1") {
    return NextResponse.json({ ok: true, engagement: await step(run, "correos de valor", () => runEngagementEmails({ dryRun: true })) })
  }
  // Correo personal de fin de mes gratis (docs/378): a quién le saldría hoy y a quién no, y por qué.
  if (params.get("checkinDryRun") === "1") {
    return NextResponse.json({ ok: true, founderCheckin: await step(run, "correo personal de fin de mes gratis", () => runFounderCheckins({ dryRun: true })) })
  }
  // Modo de prueba del resumen diario: cuenta las cuentas nuevas de 24 h sin mandar nada.
  if (params.get("digestDryRun") === "1") {
    return NextResponse.json({ ok: true, signupDigest: await step(run, "resumen de cuentas nuevas", () => sendDailySignupDigest({ dryRun: true })) })
  }

  // Candado (docs/391): dos corridas al mismo tiempo no procesan a las mismas personas.
  const lockDb = supabaseLockClient()
  if (!(await claimCronLock(lockDb, "activation-emails", maxDuration * 1000))) {
    console.error("[api/cron/activation-emails] Ya hay una corrida en curso: esta no arranca.")
    return NextResponse.json({ ok: false, skipped: "Ya hay una corrida en curso." }, { status: 409 })
  }
  try {
    return await runAllSteps(run, want, retry)
  } finally {
    await releaseCronLock(lockDb, "activation-emails")
  }
}

async function runAllSteps(run: RunState, want: (key: StepKey) => boolean, retry: string[] | null) {
  // Fallas de la corrida anterior, para que un reintento solo borre las que de verdad arregló.
  const previousFailed = retry ? await lastFailedSteps() : []

  // 1. Lo más importante para el dueño, primero y aislado.
  const signupDigest = !want("signupDigest") ? undefined : await step(run, "resumen de cuentas nuevas", () => sendDailySignupDigest())

  // 2. Lo que prometen los Términos y la Privacidad (borrar a tiempo), antes de los correos:
  // si la corrida se queda sin tiempo, lo que se salta son correos, nunca un borrado (docs/377).
  const deletionPurge = !want("deletionPurge") ? undefined : await step(run, "purga de cuentas eliminadas", () => runAccountDeletionPurge())
  // Solicitudes de recuperación resueltas hace más de 12 meses (Privacidad 1.7, docs/286).
  const recoveryPurge = !want("recoveryPurge") ? undefined : await step(run, "purga de solicitudes de recuperación", () => purgeResolvedRecoveryRequests())
  // Intentos de entrada viejos (docs/312, migración 0042).
  const rateLimitPrune = !want("rateLimitPrune") ? undefined : await step(run, "limpieza de límites de intentos", () => pruneDurableRateLimits())
  // Avisos de Stripe ya procesados de hace más de 30 días (docs/377, migración 0043).
  const stripeEventsPrune = !want("stripeEventsPrune") ? undefined : await step(run, "limpieza de avisos de Stripe", () =>
    pruneStripeEvents(getSupabaseAdminClient() as unknown as Parameters<typeof pruneStripeEvents>[0]),
  )

  const activation = !want("activation") ? undefined : await cappedStep(run, "correos de activación", async () => {
    const admin = getSupabaseAdminClient()

    let allUsers: { id: string; createdAt: string }[] = []
    let listPage = 1
    while (true) {
      const { data, error } = await admin.auth.admin.listUsers({ page: listPage, perPage: 200 })
      if (error) throw error
      allUsers = allUsers.concat(data.users.map((u) => ({ id: u.id, createdAt: u.created_at })))
      if (data.users.length < 200) break
      listPage += 1
    }

    const reminderCandidates = allUsers.filter((u) => isWithinWindow(u.createdAt, 3, 4))
    const day7Candidates = allUsers.filter((u) => isWithinWindow(u.createdAt, 7, 8))

    // Paginado (docs/386): PostgREST corta en 1000 filas sin avisar; con más, faltaban
    // cuentas con receta (recibían el recordatorio de la primera) y las primeras ventas recientes.
    const [recipeCreatedRows, importedRecipeRows] = await Promise.all([
      fetchAllPages<{ user_id: string }>((from, to) => admin.from("activity_log").select("user_id").eq("module", "recetas").eq("action", "created").order("id").range(from, to)),
      fetchAllPages<{ user_id: string }>((from, to) => admin.from("activity_log").select("user_id").eq("module", "recetas").eq("action", "imported").eq("metadata->>recipeSaved", "true").order("id").range(from, to)),
    ])
    const accountsWithRecipe = new Set([...recipeCreatedRows, ...importedRecipeRows].map((r) => r.user_id))

    const saleRows = await fetchAllPages<{ user_id: string; created_at: string }>((from, to) =>
      admin
        .from("activity_log")
        .select("user_id, created_at")
        .eq("module", "estadisticas")
        .eq("action", "imported")
        .order("created_at", { ascending: true })
        .order("id")
        .range(from, to),
    )
    const firstSaleAtByUser = new Map<string, string>()
    for (const row of saleRows ?? []) {
      if (!firstSaleAtByUser.has(row.user_id)) firstSaleAtByUser.set(row.user_id, row.created_at)
    }

    const reminderSent = await sendEach(
      reminderCandidates.filter((u) => !accountsWithRecipe.has(u.id)).map((u) => u.id),
      sendFirstRecipeReminder,
      "recordatorio de primera receta",
    )
    const day7Sent = await sendEach(
      day7Candidates.filter((u) => accountsWithRecipe.has(u.id)).map((u) => u.id),
      sendDay7MarginCheckin,
      "margen a los 7 días",
    )
    const firstSaleSent = await sendEach(
      [...firstSaleAtByUser.entries()].filter(([, at]) => isWithinWindow(at, 0, 2)).map(([id]) => id),
      sendFirstSaleReinforcement,
      "primera venta",
    )
    return {
      reminderCandidates: reminderCandidates.length,
      reminderSent,
      day7Candidates: day7Candidates.length,
      day7Sent,
      firstSaleSent,
    }
  })

  // Respaldo del programa automático de 100 cocinas fundadoras (docs/158): cuentas que no abrieron la app después del minuto.
  // Fundadoras que terminaron sus 30 días: anota si conservan su lugar y avisa al dueño si lo liberaron (docs/296).
  const founderSeats = !want("founderSeats") ? undefined : await step(run, "lugares de fundadoras", () => runFounderSeatReviews())
  // Precio de fundadora para siempre (docs/454): baja la suscripción de quien conservó su lugar.
  const founderPricing = !want("founderPricing") ? undefined : await step(run, "precio de fundadoras", () => runFounderPricing())
  const founderGrants = !want("founderGrants") ? undefined : await cappedStep(run, "cocinas fundadoras pendientes", () => runPendingFounderGrants())
  const planExpiry = !want("planExpiry") ? undefined : await cappedStep(run, "aviso de vencimiento de plan", () => runPlanExpiryReminders())
  // Pagos programados al vencer (docs/165): se aplican si Stripe ya cobró, antes de bajar a Foodie.
  const scheduledRenewals = !want("scheduledRenewals") ? undefined : await cappedStep(run, "pagos programados", () => runScheduledRenewalChecks())
  // Planes asignados que ya vencieron: pasan a Foodie con correo y aviso (docs/139).
  const expiredDowngrades = !want("expiredDowngrades") ? undefined : await cappedStep(run, "planes vencidos a Foodie", () => runExpiredPlanDowngrades())
  // Referidos (docs/179): regalos pendientes, activaciones (premio), recordatorios y vencimientos.
  const referrals = !want("referrals") ? undefined : await cappedStep(run, "referidos", () => runReferralChecks())
  // Chat de soporte (docs/349): casos respondidos sin respuesta de la persona en 24 h → cerrados
  // con la conversación por correo. Respaldo diario; también se cierran al abrir el chat o /admin.
  const supportAutoClose = !want("supportAutoClose") ? undefined : await cappedStep(run, "chat de soporte sin respuesta", () => autoCloseStale())

  // Encuesta de experiencia (docs/145): antes solo a las 4 h de uso real, y el 75 % de las
  // cuentas no llega a 2 h — nadie la recibía. Ahora también con 3 recetas propias o 3
  // días distintos de uso, lo que pase primero. Sigue saliendo una sola vez por cuenta.
  const experienceSurvey = !want("experienceSurvey") ? undefined : await cappedStep(run, "encuesta de experiencia", async () => {
    const admin = getSupabaseAdminClient()
    // Paginado: recetas y actividad pasan de 1000 filas y PostgREST cortaría en silencio.
    const [presenceRows, recipeRows, dayRows] = await Promise.all([
      fetchAllPages<{ user_id: string }>((from, to) =>
        admin.from("user_presence").select("user_id").gte("total_active_seconds", FOUR_HOURS_IN_SECONDS).order("user_id").range(from, to),
      ),
      fetchAllPages<{ owner_id: string }>((from, to) =>
        admin.from("recipes").select("owner_id").eq("is_sub_recipe", false).order("id").range(from, to),
      ),
      fetchAllPages<{ user_id: string; created_at: string }>((from, to) =>
        admin.from("activity_log").select("user_id, created_at").neq("module", "plan").order("created_at").range(from, to),
      ),
    ])
    const candidates = new Set(presenceRows.map((r) => r.user_id))
    const recipeCount = new Map<string, number>()
    for (const r of recipeRows) recipeCount.set(r.owner_id, (recipeCount.get(r.owner_id) ?? 0) + 1)
    for (const [id, n] of recipeCount) if (n >= 3) candidates.add(id)
    const days = new Map<string, Set<string>>()
    for (const r of dayRows) {
      const set = days.get(r.user_id) ?? new Set<string>()
      set.add(r.created_at.slice(0, 10))
      days.set(r.user_id, set)
    }
    for (const [id, set] of days) if (set.size >= 3) candidates.add(id)
    const ids = [...candidates]
    return { candidates: ids.length, sent: await sendEach(ids, sendFourHourExperienceSurvey, "encuesta de experiencia") }
  })

  // Correo personal del dueño a quien le quedan 5 a 3 días de su mes gratis (docs/378).
  const founderCheckin = !want("founderCheckin") ? undefined : await cappedStep(run, "correo personal de fin de mes gratis", () => runFounderCheckins())
  if (founderCheckin && !("error" in founderCheckin) && founderCheckin.sent > 0) {
    const sentTo = founderCheckin.entries.filter((e) => e.sent)
    await sendOwnerNotification({
      topic: "accounts",
      subject: `Correo personal de fin de mes gratis: ${sentTo.length} aceptados por Resend`,
      rows: sentTo.map((e, i) => [`${i + 1}. ${e.kind === "founder" ? "Cocina fundadora" : "Invitado"}`, `${e.name || "(sin nombre)"} · ${e.email} · ${e.language}`]),
      footnote: "Aceptado por el proveedor no confirma entrega. Las respuestas usan el correo de contacto como Reply-To.",
      label: "correo personal de fin de mes gratis",
      url: "/admin?tab=cuentas&sub=lista",
    }).catch((error) => console.error("[api/cron/activation-emails] No se pudo avisar del correo personal:", error))
  }

  // Correos de valor antes que los recordatorios: comparten la pausa global y, si a una
  // cuenta le toca uno útil (stock bajo, resumen, margen…), ese gana.
  const engagement = !want("engagement") ? undefined : await cappedStep(run, "correos de valor", () => runEngagementEmails())
  const reengagement = !want("reengagement") ? undefined : await cappedStep(run, "recordatorios", () => runReengagementReminders())

  const steps = { signupDigest, activation, founderSeats, founderPricing, founderGrants, planExpiry, scheduledRenewals, expiredDowngrades, referrals, supportAutoClose, experienceSurvey, deletionPurge, recoveryPurge, rateLimitPrune, stripeEventsPrune, founderCheckin, engagement, reengagement }
  const failed = Object.entries(steps)
    .filter(([, v]) => v && typeof v === "object" && "error" in v)
    .map(([k]) => k)
  const stillFailing = retry ? mergeRetryFailures(previousFailed, retry, failed) : failed
  await recordCronRun("activation-emails", stillFailing)
  // Vigilante (docs/391): si la tarea de la mañana no corrió, se avisa al dueño.
  if (!retry) await watchOtherCrons("activation-emails")
  return NextResponse.json({ ok: failed.length === 0, checkedAt: new Date().toISOString(), retried: retry, failed, stillFailing, ...steps })
}
