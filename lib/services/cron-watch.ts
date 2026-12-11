/**
 * Vigilante de tareas programadas (docs/391): cada tarea diaria revisa, al terminar, que las demás
 * hayan corrido dentro de su margen (lib/cron-jobs.ts). Si alguna ni siquiera corrió —Vercel no la
 * lanzó o se cortó antes de registrar nada— avisa al dueño (aviso y correo, tema «system»).
 * Antes, eso solo se veía al abrir /admin → Salud.
 */
import { CRON_JOBS, overdueCronJobs } from "@/lib/cron-jobs"
import { CRON_EVENT_PREFIX, latestCronRuns } from "@/lib/services/cron-runs"
import { hondurasTime } from "@/lib/services/notify-owner"
import type { sendOwnerNotification } from "@/lib/services/notify-owner"

type RunRow = { event_name: string; created_at: string }

export interface CronWatchDeps {
  readRuns?: () => Promise<RunRow[]>
  notify?: typeof sendOwnerNotification
  now?: number
}

async function readRunsFromDb(): Promise<RunRow[]> {
  const { getSupabaseAdminClient } = await import("@/lib/supabase/admin")
  const { data, error } = await getSupabaseAdminClient()
    .from("product_events")
    .select("event_name, created_at")
    .like("event_name", `${CRON_EVENT_PREFIX}%`)
    .order("created_at", { ascending: false })
    .limit(100)
  if (error) throw error
  return (data ?? []) as RunRow[]
}

/** Devuelve las tareas atrasadas (sin contar la que llama) y avisa al dueño si hay alguna. */
export async function watchOtherCrons(selfJob: string, deps: CronWatchDeps = {}): Promise<string[]> {
  const now = deps.now ?? Date.now()
  try {
    const rows = await (deps.readRuns ?? readRunsFromDb)()
    const latest = latestCronRuns(rows, CRON_JOBS.map((j) => j.job))
    const overdue = overdueCronJobs(latest, now).filter((j) => j.job !== selfJob)
    if (overdue.length === 0) return []
    const notify = deps.notify ?? (await import("@/lib/services/notify-owner")).sendOwnerNotification
    for (const job of overdue) {
      const last = latest.find((r) => r.job === job.job)?.lastRunAt
      await notify({
        topic: "system",
        subject: `La tarea «${job.label}» no corrió a tiempo`,
        rows: [
          ["Tarea", job.label],
          ["Programada", job.schedule],
          ["Última corrida registrada", last ? hondurasTime(last) : "ninguna"],
          ["Margen", `${job.maxGapHours} h`],
        ],
        footnote: "Revisa en Vercel → Cron Jobs si se lanzó y en Logs si se cortó. Desde /admin → Sistema → Salud puedes volver a correr los pasos que fallaron.",
        label: "tarea programada atrasada",
        url: "/admin?tab=sistema&sub=salud",
      })
    }
    return overdue.map((j) => j.job)
  } catch (error) {
    console.error(`[cron-watch] No se pudo revisar las otras tareas desde ${selfJob}:`, error)
    return []
  }
}
