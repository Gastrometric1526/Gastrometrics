"use client"

/**
 * Tutorial guiado progresivo (docs/221). Montado una vez en app/layout.tsx; decide qué etapa
 * toca según lo que la persona ya hizo (lib/journey.ts) y la acompaña:
 * - en la pantalla de la etapa, resalta cada botón o campo y explica qué hacer; la página
 *   sigue usable (el resaltado no bloquea los clics) y avanza cuando la persona actúa;
 * - en otra pantalla, resalta en el menú dónde tocar para llegar al módulo (sin llevar
 *   directo; solo si el menú no se encuentra queda el botón «Ir a …»);
 * - una meta (p. ej. 3 ingredientes) queda como una píldora con el progreso;
 * - las etapas de módulos abren el tutorial ya existente de esa página.
 * Las cuentas que ya existían pueden saltárselo; las nuevas, pausarlo. «Reiniciar tutorial»
 * del menú lateral lo vuelve a empezar (components/sidebar.tsx).
 */

import { attentionClosed, claimAttention } from "@/lib/attention"
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { ArrowLeft, ArrowRight, Compass, Lightbulb, MousePointerClick, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useConfirmDialog } from "@/components/confirm-dialog"
import { TOUR_DIM, TOUR_RING, computePlacement, computeTooltipPosition, getRect, isActuallyVisible, type Placement, type Rect } from "@/components/page-tour"
import { CHAPTER_GO, CHAPTER_STEPS, type JourneyChoice, type JourneyLive } from "@/components/journey/chapters"
import { OPEN_MODAL_SELECTOR, coachCovered, stepTick } from "@/components/journey/step-logic"
import { hasPendingImport } from "@/lib/recipe-import/pending-import"
import { useAuth } from "@/contexts/auth-context"
import { ACCOUNT_SKIP_KEY, saveAccountSkip } from "@/lib/journey-account"
import { useLanguage } from "@/contexts/language-context"
import { getActiveMemberScope, hasActiveMembership, hasFeatureAccess } from "@/lib/plan-access"
import { getActivePreviewMember } from "@/lib/storage/team-preview"
import { onboardingState, readOnboardingActive } from "@/lib/onboarding"
import type { FeatureKey } from "@/lib/plans"
import { ensureIngredientsLoaded, useIngredients } from "@/lib/storage/ingredients"
import { ensureRecipesLoaded, isSubRecipe, useRecipes } from "@/lib/storage/recipes"
import { ensureMenusLoaded, useMenus } from "@/lib/menus"
import { SUBRECIPE_CLASSIFICATION } from "@/types/recipe"
import {
  CHAPTERS,
  JOURNEY_EVENT,
  JOURNEY_PAUSED_KEY,
  JOURNEY_SIGNAL_EVENT,
  isJourneyRoute,
  journeyPosition,
  journeyRestarted,
  markDone,
  onChapterRoute,
  readJourney,
  skipChapter,
  skipJourney,
  mergeAccountSkip,
  endReplay,
  startJourney,
  writeJourney,
  EMPTY_JOURNEY,
  type JourneyFacts,
  type JourneyState,
} from "@/lib/journey"

// Tocar una tarjeta del recorrido no debe mover el foco ni avisar «toque afuera» al diálogo
// de abajo (Radix lo cerraría): el evento se corta en la tarjeta y el foco se queda donde estaba.
const keepDialogsOpen = {
  onPointerDown: (e: React.PointerEvent) => e.stopPropagation(),
  onMouseDown: (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
  },
}

const CARD_WIDTH = 340
const CARD_EST_HEIGHT = 230
const EMPTY_FICHA: JourneyLive["ficha"] = { linesWithIngredient: 0, costedLines: 0, yieldAmount: 0, hasName: false }
const FEATURES = Array.from(
  new Set([...CHAPTERS.flatMap((c) => c.features ?? []), ...CHAPTERS.map((c) => c.memberFeature).filter((f): f is FeatureKey => !!f && f !== "owner")]),
) as FeatureKey[]

/** Fue de la Ficha a importar una receta (docs/255): mientras importa, no se le tapa la ventana. */
const IMPORTING_KEY = "gm-journey-importing"
function readImporting(): boolean {
  try {
    return sessionStorage.getItem(IMPORTING_KEY) === "1"
  } catch {
    return false
  }
}

function readPaused(): boolean {
  try {
    return sessionStorage.getItem(JOURNEY_PAUSED_KEY) === "1"
  } catch {
    return false
  }
}

function writePaused(value: boolean) {
  try {
    if (value) sessionStorage.setItem(JOURNEY_PAUSED_KEY, "1")
    else sessionStorage.removeItem(JOURNEY_PAUSED_KEY)
  } catch {
    /* sin sessionStorage: la pausa dura hasta recargar */
  }
}

/** ¿Ya usaba la app antes del tutorial guiado? (puede saltárselo entero) */
function looksExisting(ingredients: number, recipes: number): boolean {
  if (ingredients > 0 || recipes > 0) return true
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i) || ""
      if (key === "onboarding_completed" || key.startsWith("tour_completed_")) return true
    }
  } catch {
    /* sin almacenamiento: cuenta nueva */
  }
  return false
}

function visibleRect(selector: string | null): Rect | null {
  if (!selector) return null
  const el = document.querySelector(selector)
  // Dentro de una lista plegada cerrada no cuenta como visible (docs/225).
  if (!el || !isActuallyVisible(el)) return null
  const r = getRect(el)
  if (r.width <= 0 || r.height <= 0) return null
  // Fuera de la pantalla hacia los lados = oculto (p. ej. el menú lateral cerrado en el celular).
  // Arriba o abajo no cuenta: se desplaza hasta él.
  if (r.left + r.width <= 0 || r.left >= window.innerWidth) return null
  return r
}

/**
 * Dónde tocar para ir al módulo de una etapa (pedido del dueño: el tutorial señala el clic,
 * no lleva directo): la barra inferior del celular, el menú lateral o, con el menú del
 * celular cerrado, el botón que lo abre.
 */
function navTarget(route: string): { selector: string; rect: Rect; viaMenu: boolean } | null {
  const sidebar = route === "/mi-plan" ? '[data-tour="sidebar-plan"]' : `[data-tour="nav-${route}"]`
  for (const selector of [`[data-journey-nav="${route}"]`, sidebar]) {
    const rect = visibleRect(selector)
    if (rect) return { selector, rect, viaMenu: false }
  }
  const selector = '[data-journey="menu-button"]'
  const rect = visibleRect(selector)
  return rect ? { selector, rect, viaMenu: true } : null
}

export function GuidedJourney() {
  const {user}=useAuth()
  // The global layout also mounts this on public pages. Its data hooks must
  // not warm the user's private kitchen or retry anonymous RLS reads there.
  return user ? <AuthenticatedGuidedJourney key={user.id} /> : null
}
function AuthenticatedGuidedJourney() {
  const { user } = useAuth()
  const pathname = usePathname() ?? ""
  const router = useRouter()
  const { t } = useLanguage()
  const [confirm, confirmDialog] = useConfirmDialog()
  const allIngredients = useIngredients()
  const allRecipes = useRecipes()
  // Espacio donde se está trabajando (docs/262): dentro de un negocio (?business=ID) los pasos
  // cuentan lo que se guarda en ese negocio, no en el espacio principal.
  const searchParams = useSearchParams()
  const scope = searchParams?.get("business") || null
  const scopedIngredients = useIngredients(scope)
  const scopedRecipes = useRecipes(scope)
  const [loaded, setLoaded] = useState(false)
  const [state, setState] = useState<JourneyState | null>(null)
  const stateRef = useRef(state)
  stateRef.current = state
  // Etapa que la persona está haciendo en pantalla: no se da por hecha a mitad de camino (docs/395).
  const [inProgress, setInProgress] = useState<string | null>(null)
  // Volvió de importar una receta: la Ficha todavía la está llenando (docs/395).
  const [importArriving, setImportArriving] = useState(false)
  // Fue a importar una receta (Mis Recetas): la tarjeta «Ir a la Ficha» no se muestra mientras abre la ventana.
  const [importGrace, setImportGrace] = useState(false)
  const sawImportDialogRef = useRef(false)
  const [covered, setCovered] = useState(false)
  const [paused, setPaused] = useState(false)
  const [features, setFeatures] = useState<Partial<Record<FeatureKey, boolean>>>({})
  const [member, setMember] = useState(false)
  const [memberScope, setMemberScope] = useState<string | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const [ficha, setFicha] = useState(EMPTY_FICHA)
  const [stepIndex, setStepIndex] = useState(0)
  const [rect, setRect] = useState<Rect | null>(null)
  const [ready, setReady] = useState(true)
  const [otherTourOpen, setOtherTourOpen] = useState(false)
  const [goalSeen, setGoalSeen] = useState<Record<string, boolean>>({})
  const [dialogOpen, setDialogOpen] = useState(false)
  const [popperOpen, setPopperOpen] = useState(false)
  const [cardHeight, setCardHeight] = useState(CARD_EST_HEIGHT)
  const cardRef = useRef<HTMLDivElement>(null)
  // Alto real de la tarjeta (cambia con el texto de cada paso y el idioma).
  useLayoutEffect(() => {
    const h = cardRef.current?.offsetHeight
    if (h && Math.abs(h - cardHeight) > 2) setCardHeight(h)
  })
  const missesRef = useRef(0)
  const scrolledRef = useRef<{ key: string; at: number; tries: number } | null>(null)
  const tourAckRef = useRef<string | null>(null)

  const countIngredients = (list: typeof allIngredients) => list.filter((i) => i.category !== SUBRECIPE_CLASSIFICATION).length
  const countRecipes = (list: typeof allRecipes) => list.filter((r) => !isSubRecipe(r)).length
  // Para los pasos: el espacio actual. Para desbloquear etapas: el que tenga más, para que el
  // avance no se pierda al cambiar entre el espacio principal y un negocio.
  const ingredients = useMemo(() => countIngredients(scopedIngredients), [scopedIngredients])
  const recipes = useMemo(() => countRecipes(scopedRecipes), [scopedRecipes])
  const mainIngredients = useMemo(() => countIngredients(allIngredients), [allIngredients])
  const mainRecipes = useMemo(() => countRecipes(allRecipes), [allRecipes])
  const scopedMenus = useMenus(scope || "main").length
  const mainMenus = useMenus("main").length
  const menus = Math.max(scopedMenus, mainMenus)
  const mermaActive = useMemo(() => scopedIngredients.some((i) => i.merma?.enabled), [scopedIngredients])
  const [saved, setSaved] = useState<string[]>([])
  const facts: JourneyFacts = useMemo(
    () => ({ ingredients: Math.max(ingredients, mainIngredients), recipes: Math.max(recipes, mainRecipes), menus, mermaActive: mermaActive || allIngredients.some((i) => i.merma?.enabled), features, member }),
    [ingredients, recipes, mainIngredients, mainRecipes, menus, mermaActive, allIngredients, features, member],
  )
  // Últimos conteos del espacio actual, para fijar el punto de partida al cambiar de espacio.
  const countsRef = useRef({ ingredients: 0, recipes: 0 })
  countsRef.current = { ingredients, recipes }
  const [scopeReady, setScopeReady] = useState(true)
  // Dueño dentro de un negocio (docs/263): ahí solo ve el aviso corto del negocio
  // (BusinessDetailTour). El invitado del equipo sí hace el recorrido, con sus permisos.
  // /business/main/... es el espacio principal (p. ej. Órdenes de compra), no un negocio.
  const ownerInBusiness = !member && (!!scope || /^\/business\/(?!main(\/|$))/.test(pathname))
  // La Vista previa de Equipo del dueño no corre el recorrido: se guardaría en el suyo.
  // Mientras la persona está en la bienvenida paso a paso (docs/404), la guía es su barra.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const onboarding = useMemo(() => readOnboardingActive() !== null, [pathname])
  // Quien pasó por la bienvenida (docs/404) ya fue saludado: el primer paso no repite «¡Bienvenido!».
  const onboardingDone = onboardingState(user?.user_metadata as Record<string, unknown> | undefined)
  const welcomed = !!onboardingDone
  // Pasó por la bienvenida hace poco (docs/427): lo que tenga lo acaba de traer ahí. Una cuenta
  // vieja que entra en otro aparato sigue viendo la tarjeta para elegir.
  const welcomedRecently = !!onboardingDone && (!onboardingDone.at || Date.now() - Date.parse(onboardingDone.at) < 7 * 24 * 60 * 60 * 1000)
  const enabled = !!user && loaded && scopeReady && isJourneyRoute(pathname) && !ownerInBusiness && !previewing && !onboarding

  // Al entrar a otro espacio: se cargan sus datos y se fija ahí el punto de partida, para que
  // los ingredientes que ya tenía no cuenten como recién guardados.
  useEffect(() => {
    if (!user) return
    let cancelled = false
    setScopeReady(false)
    Promise.all([ensureIngredientsLoaded(scope).catch(() => null), ensureRecipesLoaded(scope).catch(() => null)]).finally(() => {
      if (cancelled) return
      setTimeout(() => {
        if (cancelled) return
        startRef.current = countsRef.current
        setScopeReady(true)
      }, 0)
    })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, user])

  // Carga inicial: datos de la cuenta y estado guardado.
  useEffect(() => {
    if (!user) return
    let cancelled = false
    // Si se saltó en otro aparato, también aquí (docs/380). Antes de que el recorrido arranque solo.
    const local = readJourney()
    const merged = mergeAccountSkip(local, user.user_metadata?.[ACCOUNT_SKIP_KEY])
    if (merged && merged !== local) writeJourney(merged)
    setState(merged)
    setPaused(readPaused())
    Promise.all([
      ensureIngredientsLoaded().catch(() => null),
      ensureRecipesLoaded().catch(() => null),
      ensureMenusLoaded("main").catch(() => null),
      ...(scope ? [ensureMenusLoaded(scope).catch(() => null)] : []),
    ]).finally(() => {
      if (!cancelled) setLoaded(true)
    })
    return () => {
      cancelled = true
    }
  }, [user])

  // Plan y sesión de invitado: se revisan al cambiar de pantalla y cuando cambia el plan.
  useEffect(() => {
    const refresh = () => {
      setMember(hasActiveMembership())
      setMemberScope(getActiveMemberScope())
      setPreviewing(getActivePreviewMember() !== null)
      setFeatures(Object.fromEntries(FEATURES.map((f) => [f, hasFeatureAccess(f)])))
    }
    refresh()
    window.addEventListener("planChanged", refresh)
    return () => window.removeEventListener("planChanged", refresh)
  }, [pathname])

  // Cambios desde fuera (reiniciar desde el menú lateral) y señales de las pantallas.
  useEffect(() => {
    const onState = () => {
      const next = readJourney()
      // Solo un reinicio vuelve al primer paso; guardar una etapa hecha o una meta, no (docs/395).
      if (journeyRestarted(stateRef.current, next)) setStepIndex(0)
      setState(next)
      setPaused(readPaused())
    }
    const onSignal = (event: Event) => {
      const detail = (event as CustomEvent<{ name: string; data?: Partial<JourneyLive["ficha"]> }>).detail
      if (detail?.name === "ficha") setFicha({ ...EMPTY_FICHA, ...detail.data })
      if (detail?.name === "merma-saved" || detail?.name === "recipe-saved") setSaved((list) => [...list, detail.name])
      // La receta se guardó de verdad: la ficha queda hecha aunque se navegue enseguida a Mis Recetas.
      if (detail?.name === "recipe-saved") {
        const current = readJourney()
        if (current) {
          const next = markDone(current, ["ficha-basic", "ficha-advanced"])
          writeJourney(next)
          setState(next)
        }
      }
    }
    const onAck = (event: Event) => {
      tourAckRef.current = (event as CustomEvent<{ storageKey?: string }>).detail?.storageKey ?? null
    }
    window.addEventListener(JOURNEY_EVENT, onState)
    window.addEventListener(JOURNEY_SIGNAL_EVENT, onSignal)
    window.addEventListener("gm:tour:ack", onAck)
    return () => {
      window.removeEventListener(JOURNEY_EVENT, onState)
      window.removeEventListener(JOURNEY_SIGNAL_EVENT, onSignal)
      window.removeEventListener("gm:tour:ack", onAck)
    }
  }, [])

  // Las tarjetas «Ir a …», de meta y de presentación esperan a que se cierre cualquier ventana
  // abierta (Novedades, una encuesta, un diálogo de la página).
  useEffect(() => {
    if (!enabled) return
    // También espera a otro tutorial abierto, p. ej. el de plan nuevo al subir de plan.
    const check = () =>
      setDialogOpen(!!document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [data-tour-overlay]'))
    check()
    const interval = setInterval(check, 500)
    return () => clearInterval(interval)
  }, [enabled])

  // Al salir de la Ficha Técnica se olvida lo que reportó.
  useEffect(() => {
    if (!pathname.startsWith("/ficha-tecnica")) setFicha(EMPTY_FICHA)
  }, [pathname])

  // Cuenta nueva: empieza sola. Cuenta que ya existía: elige (tarjeta de presentación).
  const isExisting = useMemo(() => (loaded ? looksExisting(ingredients, recipes) : false), [loaded, ingredients, recipes])
  // La tarjeta «¿quieres el tutorial?» pide turno como todo lo que sale solo (docs/436).
  const [introTurn, setIntroTurn] = useState(false)
  useEffect(() => {
    if (!enabled || state !== null || !isExisting || welcomedRecently || introTurn) return
    let timer: ReturnType<typeof setTimeout>
    const ask = () => {
      const turn = claimAttention("offer")
      if (turn === "granted") setIntroTurn(true)
      else if (turn === "busy") timer = setTimeout(ask, 2500)
    }
    timer = setTimeout(ask, 2500)
    return () => clearTimeout(timer)
  }, [enabled, state, isExisting, welcomedRecently, introTurn])
  // Importó en la bienvenida (pedido del dueño, docs/427): empieza solo, sin pedirle agregar
  // ingredientes ni crear recetas; solo explica los módulos.
  useEffect(() => {
    if (!enabled || state !== null) return
    if (isExisting && !welcomedRecently) return
    const next = startJourney(false, { imported: isExisting })
    writeJourney(next)
    setState(next)
  }, [enabled, state, isExisting, welcomedRecently])

  const position = useMemo(() => journeyPosition(state ?? EMPTY_JOURNEY, facts, { inProgress }), [state, facts, inProgress])
  const autoDoneKey = position.autoDone.join(",")

  // Metas cumplidas y etapas que el plan no incluye se dan por hechas.
  useEffect(() => {
    if (!state || !autoDoneKey) return
    const next = markDone(state, autoDoneKey.split(","))
    if (next !== state) {
      writeJourney(next)
      setState(next)
    }
  }, [state, autoDoneKey])

  // El repaso de un módulo termina cuando ya no le queda ninguna etapa que se pueda mostrar.
  const replayOver = !!state?.replay?.length && position.status !== "waiting" && !(position.status === "active" && position.fromReplay)
  useEffect(() => {
    if (!state || !replayOver) return
    const next = endReplay(state)
    writeJourney(next)
    setState(next)
  }, [state, replayOver])

  const chapter = position.status === "active" ? position.chapter : null
  const chapterId = chapter?.id ?? null
  const onRoute = chapter ? onChapterRoute(chapter, pathname) : false
  // Modo repaso (pedido del dueño, docs/337): al reiniciar el tutorial (completo o de un módulo)
  // se echa por encima: cada paso tiene «Siguiente» aunque no se haga la acción, lo que vive en
  // una ventana cerrada se explica al centro y se saltan los pasos de «toca Siguiente/Agregar».
  const review = position.status === "active" && (!!position.fromReplay || !!state?.full)
  const reviewRef = useRef(review)
  reviewRef.current = review
  const steps = useMemo(() => {
    const all = chapterId ? CHAPTER_STEPS[chapterId] ?? [] : []
    return review ? all.filter((s) => !s.reviewSkip) : all
  }, [chapterId, review])
  // Llegó a la pantalla de la etapa. Si viene de importar una receta, la Ficha todavía la está
  // llenando: «¿importar o crear?» espera a que se vea la receta (o 5 s) en vez de volver a
  // preguntar lo que ya se importó (docs/395).
  useEffect(() => {
    if (!onRoute) return
    const arriving = readImporting() || hasPendingImport(scope)
    try {
      sessionStorage.removeItem(IMPORTING_KEY)
    } catch {}
    if (!arriving) return
    setImportArriving(true)
    const timer = setTimeout(() => setImportArriving(false), 5000)
    return () => {
      clearTimeout(timer)
      setImportArriving(false)
    }
  }, [onRoute, scope])
  useEffect(() => {
    if (ficha.hasName) setImportArriving(false)
  }, [ficha.hasName])
  // En Mis Recetas, camino a importar: la tarjeta «Ir a la Ficha» espera a que se abra la
  // ventana; si la persona la cierra sin importar, la tarjeta vuelve (docs/395).
  useEffect(() => {
    if (onRoute || !readImporting()) return
    sawImportDialogRef.current = false
    setImportGrace(true)
    const timer = setTimeout(() => setImportGrace(false), 3000)
    return () => {
      clearTimeout(timer)
      setImportGrace(false)
    }
  }, [pathname, onRoute])
  useEffect(() => {
    if (onRoute || !readImporting()) return
    if (dialogOpen) sawImportDialogRef.current = true
    else if (sawImportDialogRef.current && !hasPendingImport(scope)) {
      sawImportDialogRef.current = false
      try {
        sessionStorage.removeItem(IMPORTING_KEY)
      } catch {}
      setImportGrace(false)
    }
  }, [dialogOpen, onRoute, scope])
  const runningSteps = enabled && !paused && !!chapter && chapter.kind === "steps" && position.status === "active" && position.unlocked && onRoute
  const step = runningSteps ? steps[Math.min(stepIndex, steps.length - 1)] : null
  // Ya empezó la etapa en pantalla (pasó del primer paso): se termina aunque los datos ya la
  // muestren hecha; si sale de la pantalla, deja de contar y la etapa hecha se salta (docs/273).
  useEffect(() => {
    if (inProgress && (inProgress !== chapterId || !onRoute)) setInProgress(null)
    else if (!inProgress && runningSteps && chapterId && stepIndex > 0) setInProgress(chapterId)
  }, [inProgress, chapterId, onRoute, runningSteps, stepIndex])

  // Al empezar cada etapa: cuántos ingredientes y recetas había, para confirmar después que el
  // guardado de verdad sumó uno, y se olvidan las señales de la etapa anterior.
  const startRef = useRef({ ingredients: 0, recipes: 0 })
  useEffect(() => {
    setStepIndex(0)
    missesRef.current = 0
    startRef.current = { ingredients, recipes }
    setSaved([])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapterId])

  const completeChapter = useCallback(
    (id: string) => {
      const current = readJourney() ?? state
      if (!current) return
      const next = markDone(current, [id])
      writeJourney(next)
      setState(next)
      setStepIndex(0)
    },
    [state],
  )

  // Avanza desde un paso concreto: un clic y una condición cumplida a la vez no saltan dos pasos.
  const currentRef = useRef<{ chapterId: string; stepId: string; index: number; length: number; then?: string } | null>(null)
  currentRef.current =
    chapterId && step
      ? { chapterId, stepId: step.id, index: Math.min(stepIndex, steps.length - 1), length: steps.length, then: review && step.reviewNext ? step.reviewNext : step.then }
      : null
  const stepIndexOf = useCallback((id: string) => steps.findIndex((s) => s.id === id), [steps])
  const advanceFrom = useCallback(
    (stepId: string) => {
      const cur = currentRef.current
      if (!cur || cur.stepId !== stepId) return
      currentRef.current = { ...cur, stepId: "" }
      missesRef.current = 0
      // Caminos (docs/255): `then` lleva a otro paso o termina la etapa.
      const thenIndex = cur.then && cur.then !== "end" ? stepIndexOf(cur.then) : -1
      if (cur.then === "end" || (thenIndex < 0 && cur.index >= cur.length - 1)) completeChapter(cur.chapterId)
      else setStepIndex(thenIndex >= 0 ? thenIndex : cur.index + 1)
    },
    [completeChapter, stepIndexOf],
  )
  const goNext = () => step && advanceFrom(step.id)
  const jumpTo = useCallback(
    (id: string) => {
      const index = stepIndexOf(id)
      if (index < 0) return
      if (currentRef.current) currentRef.current = { ...currentRef.current, stepId: "" }
      missesRef.current = 0
      setStepIndex(index)
    },
    [stepIndexOf],
  )

  const goBack = () => {
    missesRef.current = 0
    const back = step?.back ? stepIndexOf(step.back) : -1
    setStepIndex((i) => (back >= 0 ? back : Math.max(0, i - 1)))
  }

  // Botones de un paso con caminos: tocar algo de la pantalla, ir a otra pantalla o seguir.
  const choose = (choice: JourneyChoice) => {
    if (choice.click) (document.querySelector(choice.click) as HTMLElement | null)?.click()
    if (choice.href) {
      const business = new URLSearchParams(window.location.search).get("business")
      try {
        sessionStorage.setItem(IMPORTING_KEY, "1")
      } catch {}
      router.push(business ? `${choice.href}${choice.href.includes("?") ? "&" : "?"}business=${encodeURIComponent(business)}` : choice.href)
    }
    if (choice.goTo) jumpTo(choice.goTo)
  }

  // Seguimiento del paso: dónde está lo resaltado, si ya se cumplió y si desapareció.
  useEffect(() => {
    if (!step) {
      setRect(null)
      return
    }
    const live: JourneyLive = { ficha, ingredients, recipes, mermaActive, start: startRef.current, saved, importArriving }
    const tick = () => {
      setOtherTourOpen(!!document.querySelector("[data-tour-overlay]"))
      // Una ventana abierta que no contiene lo resaltado: la tarjeta espera a que se cierre.
      const target = step.selector ? document.querySelector(step.selector) : null
      setCovered(coachCovered(Array.from(document.querySelectorAll(OPEN_MODAL_SELECTOR)), target))
      // Con una lista desplegable abierta (Select, Popover) la tarjeta se aparta para no taparla.
      setPopperOpen(!!document.querySelector("[data-radix-popper-content-wrapper]"))
      const r = visibleRect(step.selector)
      const decision = stepTick(step, live, !!r)
      // La persona ya tomó un camino por su cuenta (abrió «Importar» o «Nuevo»): se sigue desde ahí.
      if (decision.kind === "jump") {
        jumpTo(decision.goTo)
        return
      }
      // Se cumplió (p. ej. el ingrediente quedó guardado), aunque la ventana ya se haya cerrado.
      if (decision.kind === "advance" && step.advance === "auto") {
        missesRef.current = 0
        advanceFrom(step.id)
        return
      }
      setRect((prev) =>
        prev && r && Math.abs(prev.top - r.top) < 1 && Math.abs(prev.left - r.left) < 1 && Math.abs(prev.width - r.width) < 1 && Math.abs(prev.height - r.height) < 1
          ? prev
          : r,
      )
      // Lleva lo resaltado a la vista; si un desplazamiento suave se interrumpe, reintenta.
      if (step.selector && r) {
        const key = `${chapterId}:${step.id}`
        const outOfView = r.top < 0 || r.top + r.height > window.innerHeight
        const last = scrolledRef.current?.key === key ? scrolledRef.current : null
        if (!last || (outOfView && last.tries < 3 && Date.now() - last.at > 1200)) {
          scrolledRef.current = { key, at: Date.now(), tries: (last?.tries ?? 0) + 1 }
          document.querySelector(step.selector)?.scrollIntoView({ behavior: last ? "auto" : "smooth", block: "center" })
        }
      }
      if (decision.kind === "missing") {
        missesRef.current += 1
        // Repaso: lo que vive en una ventana cerrada se explica al centro, sin volver atrás.
        if (reviewRef.current && !step.optional) {
          setReady(true)
          return
        }
        if (missesRef.current >= 6) {
          missesRef.current = 0
          if (step.optional) {
            advanceFrom(step.id)
            return
          }
          // Volver al último paso que sí se puede mostrar (p. ej. se cerró el diálogo).
          for (let j = stepIndex - 1; j >= 0; j--) {
            const s = steps[j]
            if (s.selector && visibleRect(s.selector)) {
              setStepIndex(j)
              return
            }
          }
          if (stepIndex > 0) setStepIndex(0)
        }
        return
      }
      missesRef.current = 0
      setReady(decision.kind === "advance" || decision.ready)
      if (decision.kind === "advance") advanceFrom(step.id)
    }
    tick()
    const interval = setInterval(tick, 250)
    return () => clearInterval(interval)
  }, [step, stepIndex, steps, chapterId, ficha, ingredients, recipes, mermaActive, saved, importArriving, advanceFrom, jumpTo])

  // Pasos que avanzan cuando la persona toca lo resaltado.
  useEffect(() => {
    if (!step || step.advance !== "click" || !step.selector) return
    const { selector, id } = step
    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest?.(selector)) setTimeout(() => advanceFrom(id), 350)
    }
    document.addEventListener("click", onClick, true)
    return () => document.removeEventListener("click", onClick, true)
  }, [step, advanceFrom])

  // Etapas de módulo: abren el tutorial de esa página y siguen cuando se cierra.
  const pageTourKey = enabled && !paused && chapter?.kind === "page-tour" && position.status === "active" && position.unlocked && onRoute ? chapter.tourKey ?? null : null
  useEffect(() => {
    if (!pageTourKey || !chapterId) return
    tourAckRef.current = null
    const onClosed = (event: Event) => {
      const detail = (event as CustomEvent<{ storageKey?: string; finished?: boolean }>).detail
      if (detail?.storageKey !== pageTourKey) return
      completeChapter(chapterId)
      // Lo cerró con la X: la etapa siguiente no sale enseguida, queda la píldora (docs/436).
      if (detail.finished === false) {
        writePaused(true)
        setPaused(true)
      }
    }
    window.addEventListener("gm:tour:closed", onClosed)
    const open = setTimeout(() => window.dispatchEvent(new CustomEvent("gm:tour:restart", { detail: { storageKey: pageTourKey } })), 900)
    // Si la página no tiene ese tutorial (p. ej. bloqueada por el plan), la etapa se da por vista.
    const fallback = setTimeout(() => {
      if (tourAckRef.current !== pageTourKey) completeChapter(chapterId)
    }, 4500)
    return () => {
      window.removeEventListener("gm:tour:closed", onClosed)
      clearTimeout(open)
      clearTimeout(fallback)
    }
  }, [pageTourKey, chapterId, completeChapter])

  // En otra pantalla: se resalta dónde tocar en el menú para llegar al módulo de la etapa.
  const navRoute =
    enabled && !paused && chapter?.route && position.status === "active" && !onRoute && CHAPTER_GO[chapter.id] && !(chapter.kind === "goal" && goalSeen[chapter.id])
      ? chapter.route
      : null
  const [nav, setNav] = useState<{ rect: Rect; viaMenu: boolean } | null>(null)
  useEffect(() => {
    if (!navRoute) {
      setNav(null)
      return
    }
    let scrolledTo = ""
    const tick = () => {
      const found = navTarget(navRoute)
      setDialogOpen(!!document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [data-tour-overlay]'))
      // Dentro del menú lateral el módulo puede quedar abajo, fuera de la vista.
      if (found && found.selector !== scrolledTo && (found.rect.top < 0 || found.rect.top + found.rect.height > window.innerHeight)) {
        scrolledTo = found.selector
        document.querySelector(found.selector)?.scrollIntoView({ block: "nearest" })
      }
      setNav((prev) =>
        found && prev && prev.viaMenu === found.viaMenu && Math.abs(prev.rect.top - found.rect.top) < 1 && Math.abs(prev.rect.left - found.rect.left) < 1 && Math.abs(prev.rect.width - found.rect.width) < 1
          ? prev
          : found && { rect: found.rect, viaMenu: found.viaMenu },
      )
    }
    tick()
    const interval = setInterval(tick, 250)
    return () => clearInterval(interval)
  }, [navRoute])

  const pause = () => {
    writePaused(true)
    setPaused(true)
  }
  const resume = () => {
    writePaused(false)
    setPaused(false)
  }
  const replaying = !!state?.replay?.length
  const skip = async () => {
    // Durante el repaso de un módulo, «Saltar» solo termina ese repaso.
    if (replaying && state) {
      const next = endReplay(state)
      writeJourney(next)
      setState(next)
      return
    }
    const ok = await confirm(t("journey_skip_confirm_desc"), { title: t("journey_skip_confirm_title"), confirmLabel: t("journey_skip_confirm_ok") })
    if (!ok) return
    attentionClosed(true) // sin tutorial: lo demás tampoco sale enseguida (docs/436)
    const next = skipJourney(state ?? { ...EMPTY_JOURNEY, existing: true })
    writeJourney(next)
    setState(next)
    void saveAccountSkip({ skipped: true, at: next.at ?? Date.now() })
  }
  // «Saltar esta parte» (docs/427): la etapa queda vista. La siguiente espera en la píldora «en
  // pausa · Continuar» en vez de salir enseguida (pedido del dueño, docs/436).
  const skipPart = () => {
    if (!state || position.status !== "active") return
    const next = skipChapter(state, position.chapter.id)
    writeJourney(next)
    setState(next)
    attentionClosed(true)
    pause()
  }

  if (!enabled || typeof document === "undefined") return confirmDialog

  const stageLabel =
    position.status === "active" ? t("journey_progress").replace("{n}", String(position.index + 1)).replace("{total}", String(position.total)) : ""

  const header = (
    <div className="mb-2 flex items-center gap-2 pr-8">
      <Compass className="h-4 w-4 text-primary" />
      <span className="text-xs font-semibold text-primary">{t("journey_label")}</span>
      {stageLabel && <span className="text-xs text-muted-foreground">· {stageLabel}</span>}
    </div>
  )

  const closeButton = (
    <button
      type="button"
      onClick={pause}
      aria-label={t("journey_pause")}
      title={t("journey_pause")}
      className="absolute right-2 top-2 inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      <X className="h-4 w-4" />
    </button>
  )

  // Saltar una parte o todo el tutorial, para cualquier cuenta (docs/427; antes las nuevas solo
  // podían pausarlo). Se vuelve a empezar con «Reiniciar tutorial».
  const linkClass = "text-left text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
  const skipLink = (
    <div className="flex flex-col items-start gap-1">
      {!replaying && position.status === "active" && position.chapter.id !== "finish" && (
        <button type="button" onClick={skipPart} className={linkClass} data-testid="journey-skip-part">
          {t("journey_skip_part")}
        </button>
      )}
      <button type="button" onClick={skip} className={linkClass} data-testid="journey-skip">
        {replaying ? t("journey_skip") : t("journey_skip_all")}
      </button>
    </div>
  )

  const floating = (content: React.ReactNode) =>
    dialogOpen
      ? null
      : createPortal(
      <div
        data-gm-page-tour=""
        {...keepDialogsOpen}
        role="dialog"
        aria-label={t("journey_label")}
        className="pointer-events-auto fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom))] left-1/2 z-[1001] w-[min(380px,calc(100vw-1.5rem))] -translate-x-1/2 rounded-lg border border-border bg-card p-4 shadow-2xl md:bottom-6 print:hidden"
      >
        {content}
      </div>,
      document.body,
    )

  const pill = (label: string, onClick: () => void) =>
    createPortal(
      <button
        type="button"
        data-gm-page-tour=""
        {...keepDialogsOpen}
        data-journey-pill=""
        onClick={onClick}
        className="pointer-events-auto fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom))] left-1/2 z-[60] flex max-w-[calc(100vw-6rem)] -translate-x-1/2 items-center gap-2 rounded-md border border-border bg-card px-4 py-2 text-sm text-foreground shadow-lg transition hover:shadow-xl md:bottom-5 print:hidden"
      >
        <Compass className="h-4 w-4 shrink-0 text-primary" />
        <span className="truncate">{label}</span>
      </button>,
      document.body,
    )

  // Cuenta que ya existía y todavía no eligió.
  if (state === null) {
    if (!isExisting || !introTurn) return confirmDialog
    return (
      <>
        {floating(
          <>
            {header}
            <h3 className="mb-1 text-base font-bold text-foreground">{t("journey_existing_title")}</h3>
            <p className="text-sm leading-relaxed text-muted-foreground">{t("journey_existing_desc")}</p>
            <div className="mt-4 flex items-center justify-between gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  attentionClosed(true)
                  const next = skipJourney({ ...EMPTY_JOURNEY, existing: true })
                  writeJourney(next)
                  setState(next)
                  void saveAccountSkip({ skipped: true, at: next.at ?? Date.now() })
                }}
              >
                {t("journey_skip")}
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  const next = startJourney(true)
                  writeJourney(next)
                  setState(next)
                }}
                className="gap-1.5"
              >
                {t("journey_start")}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </>,
        )}
        {confirmDialog}
      </>
    )
  }

  if (position.status !== "active" || !chapter) return confirmDialog
  if (paused) return <>{pill(t("journey_paused_pill"), resume)}{confirmDialog}</>
  if (otherTourOpen && !step) return confirmDialog

  const go = CHAPTER_GO[chapter.id]
  // Dentro de un negocio (o el negocio del invitado), la etapa se abre en ese mismo negocio.
  const goTo = () => {
    if (!chapter.route) return
    const business = scope || (memberScope && memberScope !== "dashboard" ? memberScope : null)
    router.push(business ? `${chapter.route}?business=${encodeURIComponent(business)}` : chapter.route)
  }

  // Con un lugar del menú a la vista, la tarjeta se pone a su lado y lo resalta; si no se
  // encuentra (p. ej. el menú no cargó), queda la tarjeta flotante con «Ir a …».
  const navHint = nav && go && (
    <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-primary">
      <MousePointerClick className="h-3.5 w-3.5 shrink-0" />
      {t(nav.viaMenu ? "journey_nav_open_menu" : "journey_nav_tap").replace("{module}", t(go.module))}
    </p>
  )
  const placed = (content: React.ReactNode) => {
    if (!nav || dialogOpen) return floating(content)
    const usable = window.innerHeight - (window.innerWidth < 768 ? 64 : 0)
    const place = computePlacement(nav.rect, window.innerWidth, usable)
    const style: React.CSSProperties =
      place !== "center"
        ? { ...computeTooltipPosition(nav.rect, place, window.innerWidth, usable, CARD_WIDTH, cardHeight), transform: "none" }
        : { top: usable / 2, left: "50%", transform: "translate(-50%, -50%)" }
    const r = nav.rect
    return createPortal(
      <div className="print:hidden" data-journey-coach="">
        <div
          aria-hidden
          className="pointer-events-none fixed z-[1000] transition-all duration-300 ease-out"
          style={{ top: r.top - 6, left: r.left - 6, width: r.width + 12, height: r.height + 12, borderRadius: 12, boxShadow: `${TOUR_RING}, 0 0 0 9999px ${TOUR_DIM}` }}
        />
        <div
          aria-hidden
          className="pointer-events-none fixed z-[1000] animate-pulse rounded-lg"
          style={{ top: r.top - 8, left: r.left - 8, width: r.width + 16, height: r.height + 16, boxShadow: "0 0 0 3px hsl(var(--primary) / 0.5)" }}
        />
        <div
          data-gm-page-tour=""
          {...keepDialogsOpen}
          role="dialog"
          aria-label={t("journey_label")}
          ref={cardRef}
          style={style}
          className="pointer-events-auto fixed z-[1001] w-[min(340px,calc(100vw-2rem))] rounded-lg border border-border bg-card p-4 shadow-2xl"
        >
          {content}
        </div>
      </div>,
      document.body,
    )
  }

  // Meta con progreso (3 ingredientes, 3 recetas).
  if (chapter.kind === "goal" && chapter.goal) {
    const { current, target } = chapter.goal(facts)
    const label = `${t(go?.title ?? "journey_label")} · ${Math.min(current, target)}/${target}`
    if (goalSeen[chapter.id] || !go) return <>{pill(label, () => setGoalSeen((g) => ({ ...g, [chapter.id]: false })))}{confirmDialog}</>
    return (
      <>
        {placed(
          <>
            {closeButton}
            {header}
            <h3 className="mb-1 text-base font-bold text-foreground">{t(go.title)}</h3>
            <p className="text-sm leading-relaxed text-muted-foreground">{t(go.description)}</p>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${Math.min(100, (current / target) * 100)}%` }} />
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {Math.min(current, target)}/{target}
            </p>
            {navHint}
            <div className="mt-3 flex items-center justify-between gap-2">
              {skipLink}
              <div className="flex gap-2">
                {!onRoute && !nav && (
                  <Button size="sm" variant="outline" onClick={goTo}>
                    {t("journey_go").replace("{module}", t(go.module))}
                  </Button>
                )}
                <Button size="sm" onClick={() => setGoalSeen((g) => ({ ...g, [chapter.id]: true }))}>
                  {t("journey_got_it")}
                </Button>
              </div>
            </div>
          </>,
        )}
        {confirmDialog}
      </>
    )
  }

  // Etapa disponible pero en otra pantalla (o todavía bloqueada): tarjeta «Ir a …».
  if (!onRoute || !position.unlocked) {
    if (!go) return confirmDialog
    // Fue a importar una receta desde la Ficha (docs/255): no se tapa la ventana de importar.
    if (!onRoute && readImporting() && (dialogOpen || importGrace)) return confirmDialog
    return (
      <>
        {placed(
          <>
            {closeButton}
            {header}
            <h3 className="mb-1 text-base font-bold text-foreground">{t(go.title)}</h3>
            <p className="text-sm leading-relaxed text-muted-foreground">{t(go.description)}</p>
            {navHint}
            <div className="mt-4 flex items-center justify-between gap-2">
              {skipLink}
              {!onRoute && !nav && (
                <Button size="sm" onClick={goTo} className="gap-1.5">
                  {t("journey_go").replace("{module}", t(go.module))}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              )}
            </div>
          </>,
        )}
        {confirmDialog}
      </>
    )
  }

  // Etapa de módulo: el tutorial de la página se abre solo (efecto de arriba).
  if (chapter.kind === "page-tour" || !step) return confirmDialog
  if (otherTourOpen) return confirmDialog
  // Nunca encima de otra ventana ni de la de importar, ni preguntando de nuevo lo que se está
  // cargando (docs/395): el seguimiento sigue y la tarjeta vuelve cuando corresponde.
  // Recién llegado de importar (antes de que el efecto de arriba lo anote): también espera.
  const arriving = importArriving || readImporting() || (pathname === "/ficha-tecnica" && hasPendingImport(scope))
  if (step.quiet || covered || step.waitWhile?.({ ficha, ingredients, recipes, mermaActive, start: startRef.current, saved, importArriving: arriving })) return confirmDialog

  // Paso a paso dentro de la pantalla.
  // En el celular la barra de navegación inferior (56px + margen) tapa el borde de abajo: la
  // tarjeta se acomoda con su alto real medido, no estimado, para que «Siguiente» siempre se vea.
  const usableHeight = window.innerHeight - (window.innerWidth < 768 ? 64 : 0)
  const placement: Placement = rect ? computePlacement(rect, window.innerWidth, usableHeight) : "center"
  const cardStyle: React.CSSProperties =
    rect && placement !== "center"
      ? { ...computeTooltipPosition(rect, placement, window.innerWidth, usableHeight, CARD_WIDTH, cardHeight), transform: "none" }
      : { top: usableHeight / 2, left: "50%", transform: "translate(-50%, -50%)" }
  const isLastStep = stepIndex >= steps.length - 1
  const isLastChapter = chapter.id === "finish"
  const waitingForAction = step.advance !== "next"
  // En el repaso siempre se puede seguir con «Siguiente», también en un paso con caminos.
  const showNext = review || (!waitingForAction && !step.choices)

  return (
    <>
      {createPortal(
        <div className="print:hidden" data-journey-coach="">
          {/* Resaltado: no bloquea los clics, la pantalla sigue usable. Con una lista
              desplegable abierta (Select, Popover) no se oscurece nada: la lista queda
              debajo (z-50) y se veía apagada, como desactivada (docs/225). */}
          <div
            aria-hidden
            className={`pointer-events-none fixed z-[1000] transition-all duration-300 ease-out ${popperOpen ? "opacity-0" : "opacity-100"}`}
            style={
              rect
                ? {
                    top: rect.top - 6,
                    left: rect.left - 6,
                    width: rect.width + 12,
                    height: rect.height + 12,
                    borderRadius: 12,
                    boxShadow: `${TOUR_RING}, 0 0 0 9999px ${TOUR_DIM}`,
                  }
                : { inset: 0, boxShadow: `inset 0 0 0 9999px ${TOUR_DIM}` }
            }
          />
          {rect && waitingForAction && !popperOpen && (
            <div
              aria-hidden
              className="pointer-events-none fixed z-[1000] animate-pulse rounded-lg"
              style={{ top: rect.top - 10, left: rect.left - 10, width: rect.width + 20, height: rect.height + 20, boxShadow: "0 0 0 3px hsl(var(--primary) / 0.5)" }}
            />
          )}
          <div
            data-gm-page-tour=""
            {...keepDialogsOpen}
            role="dialog"
            aria-label={t("journey_label")}
            className={`fixed z-[1001] w-[min(340px,calc(100vw-2rem))] rounded-lg border border-border bg-card shadow-2xl transition-opacity ${
              popperOpen ? "pointer-events-none opacity-0" : "pointer-events-auto opacity-100"
            }`}
            ref={cardRef}
            style={cardStyle}
          >
            {closeButton}
            <div className="p-4 pb-3">
              {header}
              <h3 className="mb-1 pr-4 text-base font-bold text-foreground text-balance">{t(state?.imported && step.id === "hello" ? "journey_welcome_imported_title" : welcomed && step.id === "hello" ? "journey_welcome_after_title" : step.title)}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground text-pretty">{t(
                  state?.imported && step.id === "hello"
                    ? "journey_welcome_imported_desc"
                    : state?.imported && chapter.id === "welcome" && step.id === "menu"
                      ? "journey_welcome_menu_imported_desc"
                      : welcomed && step.id === "hello"
                        ? "journey_welcome_after_desc"
                        : step.description,
                )}</p>
              {step.tip && (
                <div className="mt-3 flex gap-2 rounded-lg bg-primary/5 p-2.5 text-xs leading-relaxed text-foreground">
                  <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                  <span>
                    <span className="font-semibold">{t("hint_tip_label")} </span>
                    {t(step.tip)}
                  </span>
                </div>
              )}
              {step.choices && (
                <div className="mt-4 flex flex-col gap-2">
                  {step.choices.map((choice) => (
                    <Button key={choice.label} size="sm" variant={choice.primary ? "default" : "outline"} onClick={() => choose(choice)} className="w-full justify-center">
                      {t(choice.label)}
                    </Button>
                  ))}
                </div>
              )}
              {waitingForAction && (
                <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-primary">
                  <MousePointerClick className="h-3.5 w-3.5" />
                  {t(review ? "journey_review_hint" : step.advance === "click" ? "journey_do_it" : "journey_auto")}
                </p>
              )}
              {!waitingForAction && !ready && !review && <p className="mt-3 text-xs font-medium text-primary">{t("journey_fill_it")}</p>}
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-border px-3 py-2.5">
              <div className="flex items-center gap-2">
                {stepIndex > 0 && (
                  <Button variant="ghost" size="sm" onClick={goBack} className="gap-1 px-2">
                    <ArrowLeft className="h-4 w-4" />
                    {t("tour_back")}
                  </Button>
                )}
                {skipLink}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">
                  {stepIndex + 1}/{steps.length}
                </span>
                {showNext && (
                  <Button size="sm" onClick={goNext} disabled={!ready && !review} className="gap-1.5">
                    {isLastStep ? t(isLastChapter ? "journey_finish_button" : "journey_continue") : t("tour_next")}
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}
      {confirmDialog}
    </>
  )
}
