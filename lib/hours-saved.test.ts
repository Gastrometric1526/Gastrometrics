import { describe, expect, it } from "vitest"
import { HOURS_MIDPOINT, PUBLIC_MIN_ANSWERS, accumulatedHoursSaved, publicHoursSaved, summarizeHoursSaved, totalAccumulatedHours } from "./hours-saved"

// docs/372: las horas ahorradas salen de lo que cada persona contestó; calculado a mano.
describe("horas ahorradas", () => {
  const d = (s: string) => new Date(s)

  it("valor medio de cada rango", () => {
    expect(HOURS_MIDPOINT).toEqual({ none: 0, "1_2": 1.5, "3_5": 4, "6_10": 8, gt10: 12 })
    expect(PUBLIC_MIN_ANSWERS).toBe(10)
  })

  it("acumula valor medio × semanas completas desde la cuenta", () => {
    // 12/09 → 12/11 = 61 días = 8 semanas completas; 8 × 4 = 32
    expect(accumulatedHoursSaved("3_5", d("2026-09-12T12:00:00Z"), d("2026-11-12T12:00:00Z"))).toBe(32)
    // 3 semanas × 1.5 = 4.5 → 5
    expect(accumulatedHoursSaved("1_2", d("2026-11-01T00:00:00Z"), d("2026-11-22T00:00:00Z"))).toBe(5)
  })

  it("«nada aún» o una respuesta desconocida no muestran horas", () => {
    expect(accumulatedHoursSaved("none", d("2026-01-01"), d("2026-11-01"))).toBeNull()
    expect(accumulatedHoursSaved("xyz", d("2026-01-01"), d("2026-11-01"))).toBeNull()
  })

  it("una cuenta creada después de hoy da 0", () => {
    expect(accumulatedHoursSaved("6_10", d("2026-12-01"), d("2026-11-01"))).toBe(0)
  })

  it("usa solo la última respuesta de cada persona", () => {
    const s = summarizeHoursSaved([
      { userId: "a", answer: "gt10", at: "2026-10-01T00:00:00Z" },
      { userId: "a", answer: "1_2", at: "2026-11-01T00:00:00Z" },
    ])
    expect(s.answers).toBe(1)
    expect(s.avgPerWeek).toBe(1.5)
  })

  it("con menos de 10 personas no hay cifra pública", () => {
    const rows = Array.from({ length: 9 }, (_, i) => ({ userId: `u${i}`, answer: "3_5", at: "2026-11-01T00:00:00Z" }))
    const s = summarizeHoursSaved(rows)
    expect(s.answers).toBe(9)
    expect(s.avgPerWeek).toBe(4)
    expect(s.publicAvgPerWeek).toBeNull()
  })

  it("con 10 personas: (5 × 1.5 + 5 × 8) ÷ 10 = 4.75 → 4.8", () => {
    const rows = [
      ...Array.from({ length: 5 }, (_, i) => ({ userId: `a${i}`, answer: "1_2", at: "2026-11-01T00:00:00Z" })),
      ...Array.from({ length: 5 }, (_, i) => ({ userId: `b${i}`, answer: "6_10", at: "2026-11-01T00:00:00Z" })),
    ]
    const s = summarizeHoursSaved(rows)
    expect(s.avgPerWeek).toBe(4.8)
    expect(s.publicAvgPerWeek).toBe(4.8)
  })

  it("total acumulado de todos: la última respuesta de cada uno × sus semanas", () => {
    const now = d("2026-11-12T12:00:00Z")
    const rows = [
      { userId: "a", answer: "3_5", at: "2026-10-01T00:00:00Z" }, // 8 semanas × 4 = 32
      { userId: "b", answer: "none", at: "2026-10-01T00:00:00Z" }, // nada
      { userId: "c", answer: "gt10", at: "2026-10-01T00:00:00Z" },
      { userId: "c", answer: "1_2", at: "2026-11-01T00:00:00Z" }, // 2 semanas × 1.5 = 3
    ]
    const created = new Map([["a", "2026-09-12T12:00:00Z"], ["b", "2026-01-01T00:00:00Z"], ["c", "2026-10-29T12:00:00Z"]])
    expect(totalAccumulatedHours(rows, created, now)).toBe(35)
  })

  it("las respuestas desconocidas no cuentan y sin respuestas no hay promedio", () => {
    expect(summarizeHoursSaved([{ userId: "a", answer: "xyz", at: "2026-11-01" }])).toEqual({ answers: 0, avgPerWeek: null, publicAvgPerWeek: null })
    expect(summarizeHoursSaved([])).toEqual({ answers: 0, avgPerWeek: null, publicAvgPerWeek: null })
  })

  it("lo público no dice cuántas personas respondieron hasta llegar a 10", () => {
    const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ userId: `u${i}`, answer: "3_5", at: "2026-11-01" }))
    expect(publicHoursSaved(summarizeHoursSaved(rows(PUBLIC_MIN_ANSWERS - 1)))).toEqual({ answers: 0, avgPerWeek: null })
    expect(publicHoursSaved(summarizeHoursSaved(rows(PUBLIC_MIN_ANSWERS)))).toEqual({ answers: PUBLIC_MIN_ANSWERS, avgPerWeek: 4 })
  })
})
