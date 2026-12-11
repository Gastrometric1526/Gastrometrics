/**
 * Decisiones de cada paso del tutorial guiado, sin pantalla (docs/395), para poder probarlas:
 * qué hace el paso en cada vuelta del seguimiento y si la tarjeta se puede mostrar.
 */

import type { CoachStep, JourneyLive } from "@/components/journey/chapters"

export type StepTick =
  | { kind: "jump"; goTo: string } // la persona tomó un camino por su cuenta
  | { kind: "advance" } // el paso se cumplió
  | { kind: "missing" } // lo resaltado no está en pantalla
  | { kind: "show"; ready: boolean }

/**
 * Un paso «auto» avanza en cuanto se cumple su condición, aunque lo que resaltaba ya no esté:
 * guardar un ingrediente o importar una lista cierra la ventana, y si el guardado tardaba más
 * que la espera de «lo resaltado desapareció», el paso volvía a «Toca Nuevo» (docs/395).
 */
export function stepTick(step: CoachStep, live: JourneyLive, targetVisible: boolean): StepTick {
  const jump = step.jumps?.find((j) => j.when(live))
  if (jump) return { kind: "jump", goTo: jump.goTo }
  if (step.advance === "auto" && step.ready?.(live)) return { kind: "advance" }
  if (step.selector && !targetVisible) return { kind: "missing" }
  const ready = step.ready ? step.ready(live) : true
  if (ready && step.ready && step.advance === "click") return { kind: "advance" }
  return { kind: "show", ready }
}

/**
 * ¿Hay una ventana abierta que no contiene lo que señala el paso? Entonces la tarjeta no se
 * muestra: quedaría encima de la ventana tapando sus botones (p. ej. «¡Listo, importaste!»
 * o «Toca Merma» mientras la ventana de importar termina de guardar). Mismo criterio que las
 * pistas (docs/371).
 */
export function coachCovered(openModals: Element[], target: Element | null): boolean {
  if (openModals.length === 0) return false
  return !(target && openModals.some((modal) => modal.contains(target)))
}

/** Ventanas abiertas de la página (las tarjetas del recorrido no llevan data-state). */
export const OPEN_MODAL_SELECTOR = '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]'
