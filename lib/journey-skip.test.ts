import { describe, expect, it } from "vitest"
import { EMPTY_JOURNEY, journeyControlsTours, restartJourney, skipJourney, startJourney, toursSilenced, mergeAccountSkip } from "./journey"

// Pedido del dueño (docs/380): si la persona se salta el tutorial, ya no se le muestra.
describe("saltar el tutorial", () => {
  it("con el tutorial saltado, los tutoriales de página ya no se abren solos", () => {
    const skipped = skipJourney(startJourney(true))
    expect(toursSilenced(skipped)).toBe(true)
    // Las invitaciones (docs/367) siguen su propia regla: no esperan a un tutorial saltado.
    expect(journeyControlsTours(skipped)).toBe(false)
  })

  it("terminado (no saltado), los de página sí se abren al entrar a un módulo nuevo", () => {
    const finished = { ...startJourney(false), done: ["finish"] }
    expect(toursSilenced(finished)).toBe(false)
  })

  it("«Reiniciar tutorial» de un módulo sí lo muestra aunque se haya saltado", () => {
    const replay = { ...skipJourney(startJourney(true)), replay: ["inventario"] }
    expect(toursSilenced(replay)).toBe(true) // lo abre el recorrido, no la página sola
  })

  it("el salto guardado en la cuenta vale en otro aparato", () => {
    const remote = { skipped: true, at: 1000 }
    // Aparato nuevo: no hay estado local.
    expect(mergeAccountSkip(null, remote)?.skipped).toBe(true)
    // Aparato con el tutorial en curso: se salta también.
    expect(mergeAccountSkip(startJourney(false), remote)?.skipped).toBe(true)
  })

  it("reiniciar después del salto gana sobre el salto viejo de la cuenta", () => {
    const restarted = { ...restartJourney(skipJourney(startJourney(true))), at: 2000 }
    expect(mergeAccountSkip(restarted, { skipped: true, at: 1000 })?.skipped).toBe(false)
  })

  it("sin nada guardado en la cuenta, no cambia nada", () => {
    expect(mergeAccountSkip(null, undefined)).toBe(null)
    const local = startJourney(false)
    expect(mergeAccountSkip(local, { foo: 1 })).toBe(local)
    expect(mergeAccountSkip(EMPTY_JOURNEY, { skipped: false, at: 5 })).toBe(EMPTY_JOURNEY)
  })
})
