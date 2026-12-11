import { describe, expect, it } from "vitest"
import { readFileSync } from "fs"
import path from "path"

// docs/390: con 60 s la tarea diaria llegaba a 47 s y se saltaba cada día recordatorios,
// correos de valor y el correo personal de fin de mes; un día pasó de 60 s y Vercel la cortó
// sin registrar nada. Con Fluid compute (encendido en el proyecto), Hobby permite 300 s gratis.
const route = readFileSync(path.join(__dirname, "..", "app", "api", "cron", "activation-emails", "route.ts"), "utf8")
const num = (re: RegExp) => Number(route.match(re)![1].replace(/_/g, ""))

describe("tiempo de la tarea diaria", () => {
  it("tiene 300 s y su presupuesto deja margen para registrar la corrida", () => {
    const max = num(/export const maxDuration = ([\d_]+)/)
    const budget = num(/const RUN_TIME_BUDGET_MS = ([\d_]+)/)
    expect(max).toBe(300)
    expect(budget).toBeLessThanOrEqual(max * 1000 - 45_000)
    expect(budget).toBeGreaterThanOrEqual(200_000)
  })
})
