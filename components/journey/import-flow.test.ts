/**
 * Recorrido guiado después de importar (docs/395). El dueño: «los tutoriales y el sistema de
 * empezar importando se traba o se sobremontan o vuelven a empezar después de ya haber
 * importado algo». Cada caso de abajo es una de las causas que se encontraron.
 */
import { describe, expect, it } from "vitest"
import { CHAPTER_STEPS, type CoachStep, type JourneyLive } from "./chapters"
import { coachCovered, stepTick } from "./step-logic"
import {
  CHAPTERS,
  journeyPosition,
  journeyRestarted,
  markDone,
  pageTourWaits,
  restartJourney,
  skipJourney,
  startJourney,
  type JourneyFacts,
  type JourneyState,
} from "@/lib/journey"

const allFeatures = { merma: true, ingredients: true, recipes: true, stats_panorama: true, manual_sales: true, menus: true, inventory: true }
const facts = (over: Partial<JourneyFacts> = {}): JourneyFacts => ({ ingredients: 0, recipes: 0, menus: 0, mermaActive: false, features: allFeatures, ...over })
const live = (over: Partial<JourneyLive> = {}): JourneyLive => ({
  ficha: { linesWithIngredient: 0, costedLines: 0, yieldAmount: 0, hasName: false },
  ingredients: 0,
  recipes: 0,
  mermaActive: false,
  start: { ingredients: 0, recipes: 0 },
  saved: [],
  importArriving: false,
  ...over,
})
const stepOf = (chapter: string, id: string): CoachStep => {
  const step = CHAPTER_STEPS[chapter].find((s) => s.id === id)
  if (!step) throw new Error(`${chapter}/${id}`)
  return step
}
const afterWelcome: JourneyState = markDone(startJourney(false), ["welcome"])
const activeId = (state: JourneyState, f: JourneyFacts, inProgress?: string | null) => {
  const p = journeyPosition(state, f, { inProgress })
  return p.status === "active" ? p.chapter.id : p.status
}

describe("importar ingredientes dentro del recorrido (docs/395)", () => {
  it("la etapa que se está haciendo no se salta a mitad de camino al importar", () => {
    // Antes: al guardarse la lista, «Agrega tu primer ingrediente» se daba por hecha y el
    // recorrido saltaba a Merma con la ventana de importar todavía abierta.
    expect(activeId(afterWelcome, facts({ ingredients: 12 }), "ingredients-add")).toBe("ingredients-add")
    // Sin estar haciéndola (p. ej. importó desde otra pantalla), lo ya hecho se salta (docs/273).
    expect(activeId(afterWelcome, facts({ ingredients: 12 }), null)).toBe("merma")
  })

  it("al terminar la etapa sigue una sola vez a la siguiente, sin volver a pedir importar", () => {
    const done = markDone(afterWelcome, ["ingredients-add"])
    const p = journeyPosition(done, facts({ ingredients: 12 }))
    expect(p.status === "active" && p.chapter.id).toBe("merma")
    expect(p.autoDone).toEqual(["ingredients-three"])
    // Con menos de 3 importados: la meta con su progreso, no otra vez «importa tu lista».
    expect(activeId(done, facts({ ingredients: 2 }))).toBe("ingredients-three")
  })

  it("el paso «importar» avanza a «¡Listo!» cuando se guardó, aunque la ventana ya se haya cerrado", () => {
    const step = stepOf("ingredients-add", "import")
    expect(step.then).toBe("import-done")
    const saved = live({ ingredients: 12, start: { ingredients: 0, recipes: 0 } })
    expect(stepTick(step, saved, false)).toEqual({ kind: "advance" })
    expect(stepTick(step, saved, true)).toEqual({ kind: "advance" })
    expect(stepOf("ingredients-add", "import-done").then).toBe("end")
  })

  it("cerrar la ventana de importar sin importar vuelve a ofrecer los dos caminos", () => {
    const step = stepOf("ingredients-add", "import")
    expect(stepTick(step, live(), false)).toEqual({ kind: "missing" })
    expect(step.back).toBe("choose")
  })

  it("no pone una tarjeta encima de la ventana de importar", () => {
    expect(stepOf("ingredients-add", "import").quiet).toBe(true)
  })

  it("«Agregar» de uno por uno avanza al guardar aunque el guardado tarde (no vuelve a «Toca Nuevo»)", () => {
    const step = stepOf("ingredients-add", "submit")
    // La ventana ya se cerró y el ingrediente quedó guardado: avanza, no cuenta como «desapareció».
    expect(stepTick(step, live({ ingredients: 1 }), false)).toEqual({ kind: "advance" })
    // Todavía guardando: espera.
    expect(stepTick(step, live({ ingredients: 0 }), true)).toEqual({ kind: "show", ready: false })
  })

  it("elegir «Importar» o abrir la ventana por su cuenta lleva al mismo paso", () => {
    const choose = stepOf("ingredients-add", "choose")
    expect(choose.choices?.[0].goTo).toBe("import")
    const dialogOpen = choose.jumps?.find((j) => j.goTo === "import")
    expect(dialogOpen).toBeTruthy()
  })
})

describe("importar una receta desde la Ficha (docs/395)", () => {
  it("al volver de importar, no pregunta otra vez «¿importar o crear?» mientras la receta carga", () => {
    const choose = stepOf("ficha-basic", "choose")
    expect(choose.waitWhile?.(live({ importArriving: true }))).toBe(true)
    expect(choose.waitWhile?.(live({ importArriving: false }))).toBe(false)
    // En cuanto la Ficha muestra la receta, salta a revisarla.
    const loaded = live({ ficha: { linesWithIngredient: 3, costedLines: 3, yieldAmount: 4, hasName: true } })
    expect(stepTick(choose, loaded, true)).toEqual({ kind: "jump", goTo: "subrecipe-imported" })
  })

  it("guardar la receta importada termina la Ficha y sigue a Mis Recetas", () => {
    const atFicha = markDone(afterWelcome, ["ingredients-add", "ingredients-three", "merma"])
    const saved = markDone(atFicha, ["ficha-basic", "ficha-advanced"])
    expect(activeId(saved, facts({ ingredients: 8, recipes: 1, mermaActive: true }))).toBe("recipes")
  })
})

describe("la tarjeta nunca queda encima de otra ventana (docs/395)", () => {
  const modal = { contains: (el: unknown) => el === inside } as unknown as Element
  const inside = {} as Element
  const outside = {} as Element
  it("con una ventana abierta, solo se muestra si lo resaltado está dentro", () => {
    expect(coachCovered([], outside)).toBe(false)
    expect(coachCovered([modal], inside)).toBe(false)
    expect(coachCovered([modal], outside)).toBe(true)
    // Un paso sin nada resaltado («¡Listo, importaste!») espera a que se cierre la ventana.
    expect(coachCovered([modal], null)).toBe(true)
  })
})

describe("guardar el recorrido no lo vuelve a empezar (docs/395)", () => {
  it("dar una etapa por hecha o cumplir una meta no es reiniciar", () => {
    const next = markDone(afterWelcome, ["ingredients-add", "ingredients-three"])
    expect(journeyRestarted(afterWelcome, next)).toBe(false)
    expect(journeyRestarted(afterWelcome, { ...afterWelcome, replay: [] })).toBe(false)
  })

  it("reiniciar, saltar o empezar un repaso sí", () => {
    expect(journeyRestarted(afterWelcome, restartJourney(afterWelcome, 1))).toBe(true)
    expect(journeyRestarted(afterWelcome, skipJourney(afterWelcome, 1))).toBe(true)
    expect(journeyRestarted(afterWelcome, { ...afterWelcome, replay: ["merma"] })).toBe(true)
    expect(journeyRestarted({ ...afterWelcome, replay: ["merma", "ficha-basic"] }, { ...afterWelcome, replay: ["ficha-basic"] })).toBe(false)
    expect(journeyRestarted(null, afterWelcome)).toBe(true)
  })
})

describe("invitado del equipo (docs/263, docs/395)", () => {
  const member = (over: Partial<JourneyFacts> = {}) => facts({ member: true, ...over })
  it("el tutorial de la página no se abre solo encima del recorrido, igual que para el dueño", () => {
    expect(pageTourWaits(afterWelcome)).toBe(true)
    expect(pageTourWaits(null)).toBe(true)
    // Configuración y /admin lo ignoran a propósito.
    expect(pageTourWaits(afterWelcome, { ignoreJourney: true })).toBe(false)
    // Terminado: se abren solos; saltado: solo las pistas.
    const finished = markDone(afterWelcome, CHAPTERS.map((c) => c.id))
    expect(pageTourWaits(finished)).toBe(false)
    const skipped = skipJourney(afterWelcome)
    expect(pageTourWaits(skipped)).toBe(true)
    expect(pageTourWaits({ ...skipped, done: ["finish"] }, { isHint: true })).toBe(false)
  })

  it("al importar en el negocio, su etapa tampoco se salta a mitad de camino", () => {
    expect(activeId(afterWelcome, member({ ingredients: 5 }), "ingredients-add")).toBe("ingredients-add")
    const done = markDone(afterWelcome, ["ingredients-add"])
    expect(activeId(done, member({ ingredients: 5 }))).toBe("merma")
    // Sin permiso de merma: sigue a la Ficha, nunca vuelve a pedir ingredientes.
    expect(activeId(done, member({ ingredients: 5, features: { ...allFeatures, merma: false } }))).toBe("ficha-basic")
  })
})
