import { describe, expect, it } from "vitest"
import { CRON_JOBS, mergeRetryFailures, overdueCronJobs, parseRetrySteps } from "./cron-jobs"

// docs/391: el sistema avisa si una tarea ni siquiera corrió, y los pasos fallidos se
// reintentan solos, sin repetir la corrida completa.
const H = 3_600_000
const now = Date.parse("2026-12-12T08:30:00Z")
const run = (job: string, hoursAgo: number | null) => ({ job, lastRunAt: hoursAgo === null ? null : new Date(now - hoursAgo * H).toISOString(), ok: true, failedSteps: [] })

describe("tareas atrasadas", () => {
  it("las dos tareas diarias, con 26 h de margen", () => {
    expect(CRON_JOBS.map((j) => [j.job, j.maxGapHours])).toEqual([["activation-emails", 26], ["keep-alive", 26]])
  })
  it("corrió hace 18 h: al día", () => {
    expect(overdueCronJobs([run("activation-emails", 18)], now)).toEqual([])
  })
  it("corrió hace 42 h: atrasada", () => {
    expect(overdueCronJobs([run("activation-emails", 42)], now).map((j) => j.job)).toEqual(["activation-emails"])
  })
  it("sin ningún registro también cuenta como atrasada", () => {
    expect(overdueCronJobs([run("activation-emails", null)], now).map((j) => j.job)).toEqual(["activation-emails"])
  })
})

describe("reintentar pasos", () => {
  const known = ["founderSeats", "engagement", "reengagement"]
  it("acepta solo pasos conocidos, sin repetir", () => {
    expect(parseRetrySteps("founderSeats, engagement,engagement,borrarTodo", known)).toEqual(["founderSeats", "engagement"])
  })
  it("sin parámetro, corrida completa", () => {
    expect(parseRetrySteps(null, known)).toBeNull()
    expect(parseRetrySteps("", known)).toBeNull()
  })
  it("lo que salió bien deja de figurar; lo no reintentado y lo que volvió a fallar se queda", () => {
    expect(mergeRetryFailures(["founderSeats", "engagement", "reengagement"], ["founderSeats", "engagement"], ["engagement"])).toEqual(["engagement", "reengagement"])
  })
  it("si todo se reintentó y salió bien, queda sin fallas", () => {
    expect(mergeRetryFailures(["founderSeats"], ["founderSeats"], [])).toEqual([])
  })
})

describe("lista de pasos", () => {
  it("es la misma que la de la tarea diaria (lo que se registra en «fail:…»)", async () => {
    const { readFileSync } = await import("fs")
    const src = readFileSync(require("path").join(__dirname, "..", "app", "api", "cron", "activation-emails", "route.ts"), "utf8")
    const keys = src.match(/const steps = \{ ([^}]+) \}/)![1].split(",").map((k) => k.trim())
    const { DAILY_STEP_KEYS } = await import("./cron-jobs")
    expect([...DAILY_STEP_KEYS]).toEqual(keys)
  })
})
