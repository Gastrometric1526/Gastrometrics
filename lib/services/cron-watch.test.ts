import { describe, expect, it, vi } from "vitest"
import { watchOtherCrons } from "./cron-watch"

// docs/391: si una tarea ni siquiera corre, la otra avisa al dueño (aviso y correo, tema «system»).
const H = 3_600_000
const now = Date.parse("2026-12-12T08:30:00Z")
const ago = (h: number) => new Date(now - h * H).toISOString()

describe("vigilante de tareas", () => {
  it("la tarea de la mañana avisa si la de correos no corrió en 26 h", async () => {
    const notify = vi.fn(async (_input: { subject: string; topic?: string; url?: string }) => true)
    const rows = [{ event_name: "cron:activation-emails:ok", created_at: ago(42) }, { event_name: "cron:keep-alive:ok", created_at: ago(24) }]
    const overdue = await watchOtherCrons("keep-alive", { readRuns: async () => rows, notify, now })
    expect(overdue).toEqual(["activation-emails"])
    expect(notify).toHaveBeenCalledTimes(1)
    expect(notify.mock.calls[0][0]).toMatchObject({ topic: "system", url: "/admin?tab=sistema&sub=salud" })
    expect(String(notify.mock.calls[0]![0].subject)).toContain("Correos y procesos diarios")
  })
  it("no se vigila a sí misma ni avisa si todo corrió", async () => {
    const notify = vi.fn(async (_input: { subject: string; topic?: string; url?: string }) => true)
    const rows = [{ event_name: "cron:activation-emails:fail:x", created_at: ago(18) }, { event_name: "cron:keep-alive:ok", created_at: ago(60) }]
    expect(await watchOtherCrons("keep-alive", { readRuns: async () => rows, notify, now })).toEqual([])
    expect(notify).not.toHaveBeenCalled()
  })
  it("si no puede leer el registro, no rompe la tarea", async () => {
    const notify = vi.fn(async (_input: { subject: string; topic?: string; url?: string }) => true)
    expect(await watchOtherCrons("keep-alive", { readRuns: async () => { throw new Error("sin base") }, notify, now })).toEqual([])
  })
})
