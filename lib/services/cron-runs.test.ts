import { describe, expect, it } from "vitest"
import { cronStepHistory, isInternalProductEvent, latestCronRuns } from "./cron-runs"

describe("registro de tareas programadas (docs/195)", () => {
  it("lee la última ejecución de cada tarea", () => {
    const rows = [
      { event_name: "cron:activation-emails:fail:engagement,reengagement", created_at: "2026-10-24T14:00:00Z" },
      { event_name: "cron:activation-emails:ok", created_at: "2026-10-23T14:00:00Z" },
      { event_name: "cron:keep-alive:ok", created_at: "2026-10-24T08:00:00Z" },
    ]
    const [a, k, x] = latestCronRuns(rows, ["activation-emails", "keep-alive", "otra"])
    expect(a).toMatchObject({ ok: false, failedSteps: ["engagement", "reengagement"], lastRunAt: "2026-10-24T14:00:00Z" })
    expect(k).toMatchObject({ ok: true, failedSteps: [] })
    expect(x).toMatchObject({ lastRunAt: null, ok: null })
  })
  it("separa los eventos internos del embudo", () => {
    expect(isInternalProductEvent("cron:keep-alive:ok")).toBe(true)
    expect(isInternalProductEvent("feedback_archived")).toBe(true)
    expect(isInternalProductEvent("signup_completed")).toBe(false)
  })
})

describe("cronStepHistory (último día bueno de cada paso, docs/396)", () => {
  const job = "activation-emails"
  // La más nueva primero, como las devuelve la consulta.
  const rows = [
    { event_name: "cron:activation-emails:fail:founderSeats,reengagement", created_at: "2026-12-11T15:52:00.000Z" },
    { event_name: "cron:activation-emails:fail:founderSeats", created_at: "2026-12-10T15:50:00.000Z" },
    { event_name: "cron:keep-alive:ok", created_at: "2026-12-10T09:00:00.000Z" },
    { event_name: "cron:activation-emails:ok", created_at: "2026-12-09T15:51:00.000Z" },
  ]

  it("da, por paso, el último día que salió bien y desde cuándo falla", () => {
    const h = cronStepHistory(rows, job, ["founderSeats", "reengagement", "engagement"])
    expect(h).toEqual([
      { step: "founderSeats", failing: true, lastOkAt: "2026-12-09T15:51:00.000Z", failingSince: "2026-12-10T15:50:00.000Z" },
      { step: "reengagement", failing: true, lastOkAt: "2026-12-10T15:50:00.000Z", failingSince: "2026-12-11T15:52:00.000Z" },
      { step: "engagement", failing: false, lastOkAt: "2026-12-11T15:52:00.000Z", failingSince: null },
    ])
  })

  it("sin ninguna corrida buena, lastOkAt es null", () => {
    const h = cronStepHistory(rows.slice(0, 2), job, ["founderSeats"])
    expect(h[0]).toEqual({ step: "founderSeats", failing: true, lastOkAt: null, failingSince: "2026-12-10T15:50:00.000Z" })
  })

  it("sin corridas, todo es null y no falla", () => {
    expect(cronStepHistory([], job, ["activation"])).toEqual([{ step: "activation", failing: false, lastOkAt: null, failingSince: null }])
  })
})
