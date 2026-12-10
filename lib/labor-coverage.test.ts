import { describe, expect, it } from "vitest"
import { laborShiftCoverage } from "./labor"

const shift = (date: string) => ({ id: date, staffId: "a", date, start: "08:00", end: "16:00", hours: 8, rate: 50 })
const days = (from: number, to: number, month = "11") =>
  Array.from({ length: to - from + 1 }, (_, i) => shift(`2026-${month}-${String(from + i).padStart(2, "0")}`))

// Auditoría (docs/380): con un solo turno anotado, Finanzas deja el monto mensual y usa solo ese turno.
describe("¿los turnos cubren todo el período?", () => {
  it("turnos todo el mes (con días libres sueltos): completo", () => {
    const shifts = days(1, 30).filter((s) => !s.date.endsWith("-09") && !s.date.endsWith("-16"))
    expect(laborShiftCoverage(shifts, "2026-11-01", "2026-11-30", "2026-12-10").partial).toBe(false)
  })

  it("empezó a anotar turnos el 20: parcial, con el primer día anotado", () => {
    const c = laborShiftCoverage(days(20, 30), "2026-11-01", "2026-11-30", "2026-12-10")
    expect(c.partial).toBe(true)
    expect(c.firstDay).toBe("2026-11-20")
    expect(c.daysWithShifts).toBe(11)
  })

  it("dejó de anotar a mitad de mes: parcial", () => {
    expect(laborShiftCoverage(days(1, 10), "2026-11-01", "2026-11-30", "2026-12-10").partial).toBe(true)
  })

  it("mes en curso: solo cuenta hasta hoy", () => {
    expect(laborShiftCoverage(days(1, 9, "12"), "2026-12-01", "2026-12-31", "2026-12-10").partial).toBe(false)
  })

  it("sin turnos en el período: no aplica", () => {
    expect(laborShiftCoverage([], "2026-11-01", "2026-11-30", "2026-12-10")).toEqual({ partial: false, daysWithShifts: 0, firstDay: null, lastDay: null })
  })
})
