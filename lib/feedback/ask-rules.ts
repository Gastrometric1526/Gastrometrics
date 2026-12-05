/**
 * Cuándo pedirle una opinión a la persona (docs/173). Puro, cubierto por pruebas.
 *
 * Plan del dueño: pedir la calificación en momentos de valor real (no solo por tiempo) y
 * hacer preguntas cortas en momentos clave, sin ser intrusivos:
 * - como mucho UNA pregunta (calificación o pregunta corta) cada 5 días;
 * - siempre con «Ahora no»;
 * - lo respondido no se vuelve a preguntar; lo cerrado sin responder se ofrece una sola
 *   vez más, después de 14 días (la calificación, después de 30).
 *
 * docs/265 (pedido del dueño: una opinión completa a lo largo de los meses, de a poco):
 * - la calificación se pide una sola vez, con 5 caritas de un toque (la repetición cada 90
 *   días se quitó a pedido del dueño: era molesta);
 * - cuando ya respondió varias preguntas y no queda ninguna que aplique, una invitación final
 *   a dejar una reseña pública. Va igual para todos, sin mirar la nota (nunca filtrar quién
 *   recibe la invitación, docs/173), y se ofrece como mucho 2 veces, con 60 días entre ellas.
 */

export type ValueMoment =
  | "first_priced_recipe" // primera receta con costo y precio sugerido
  | "first_pdf" // primer PDF exportado
  | "cascade_recalc" // un cambio de precio recalculó varias recetas
  | "first_ingredient"
  | "first_business"
  | "first_ocr"
  | "first_inventory_count" // primer inventario registrado
  | "first_purchase_order"
  | "first_menu"
  | "first_sales_import"

export type QuestionKey =
  | "pain"
  | "menu_size"
  | "price_source"
  | "blocker"
  | "ocr_accuracy"
  | "team"
  | "testimonial"
  | "improve"
  // docs/230
  | "price_reaction"
  | "pdf_use"
  | "price_changes"
  | "inventory_freq"
  | "order_channel"
  | "pos_system"
  | "menu_purpose"
  | "previous_tool"
  | "found_us"
  // docs/342
  | "open_feedback"
  // docs/372
  | "hours_saved"

export type QuestionKind = "choice" | "scale" | "text"

export interface QuestionDef {
  key: QuestionKey
  kind: QuestionKind
  /** Opciones (claves de texto) para «choice»; la última puede ser «otro» con texto libre. */
  options?: string[]
  /** Si la respuesta de texto puede mostrarse como testimonio (pide permiso). */
  askConsent?: boolean
  /** Texto de ayuda propio en el campo (`q_<clave>_placeholder`) en vez del genérico. */
  placeholder?: boolean
}

/** En orden de prioridad: si dos aplican, sale la primera. */
export const QUESTIONS: QuestionDef[] = [
  { key: "improve", kind: "text" },
  { key: "blocker", kind: "choice", options: ["start", "loading", "prices", "time", "other"] },
  { key: "ocr_accuracy", kind: "scale" },
  { key: "price_source", kind: "choice", options: ["receipts", "supplier_list", "market", "other"] },
  { key: "menu_size", kind: "choice", options: ["lt10", "10_30", "31_60", "gt60"] },
  { key: "pain", kind: "choice", options: ["costs", "prices", "inventory", "waste", "suppliers", "other"] },
  // docs/230: una por momento de valor, después de las del plan original.
  { key: "price_reaction", kind: "choice", options: ["low", "right", "high", "not_selling"] },
  { key: "pdf_use", kind: "choice", options: ["kitchen", "owner", "accounting", "clients", "other"] },
  { key: "price_changes", kind: "choice", options: ["weekly", "monthly", "quarterly", "rarely"] },
  { key: "inventory_freq", kind: "choice", options: ["daily", "weekly", "monthly", "rarely"] },
  { key: "order_channel", kind: "choice", options: ["whatsapp", "phone", "email", "in_person", "other"] },
  { key: "pos_system", kind: "choice", options: ["loyverse", "square", "toast", "manual", "other"] },
  { key: "menu_purpose", kind: "choice", options: ["carta", "daily", "event", "catering", "other"] },
  { key: "team", kind: "choice", options: ["solo", "small", "team"] },
  // docs/372: la cifra pública de horas ahorradas sale de estas respuestas (lib/hours-saved.ts).
  { key: "hours_saved", kind: "choice", options: ["none", "1_2", "3_5", "6_10", "gt10"] },
  // docs/342–344 (pedido del dueño): opinión directa con campo para escribir, solo cuando la
  // persona ya usó la app de verdad (`openFeedbackReady`). Su turno depende del contexto
  // (`nextQuestion`): solo se le adelantan las urgentes y las de algo que acaba de pasar.
  { key: "open_feedback", kind: "text", placeholder: true },
  { key: "testimonial", kind: "text", askConsent: true },
  // docs/230: generales, las de menor prioridad.
  { key: "previous_tool", kind: "choice", options: ["excel", "paper", "memory", "software", "none"] },
  { key: "found_us", kind: "choice", options: ["instagram", "google", "recommendation", "other"] },
]

export const ASK_COOLDOWN_MS = 5 * 24 * 60 * 60 * 1000
export const QUESTION_RETRY_MS = 14 * 24 * 60 * 60 * 1000
export const RATING_RETRY_MS = 30 * 24 * 60 * 60 * 1000
export const REVIEW_INVITE_RETRY_MS = 60 * 24 * 60 * 60 * 1000
/** Preguntas respondidas antes de invitar a la reseña pública. */
export const REVIEW_INVITE_MIN_ANSWERS = 5
const DAY_MS = 24 * 60 * 60 * 1000

export interface AskRecord {
  status: "answered" | "dismissed"
  at: number
  shows: number
}

export interface AskState {
  lastAskAt?: number
  moments: Partial<Record<ValueMoment, number>>
  rating?: AskRecord
  questions: Partial<Record<QuestionKey, AskRecord>>
  /** Invitación final a la reseña pública (docs/265). */
  reviewInvite?: AskRecord
  /** «Regala un mes, gana un mes» a las 3 horas de uso (docs/337). */
  referralInvite?: AskRecord
}

export interface AskContext {
  now: number
  accountCreatedAt?: string | null
  activeDays: number
  recipeCount: number | null
  /** El plan asignado vence en 3 días o menos. */
  planExpiringSoon: boolean
  onboardingDone: boolean
  /** Tiempo de uso real (user_presence.total_active_seconds); null si no se pudo leer. */
  activeSeconds?: number | null
}

export function emptyAskState(): AskState {
  return { moments: {}, questions: {} }
}

function canShowAgain(rec: AskRecord | undefined, retryMs: number, now: number): boolean {
  if (!rec) return true
  if (rec.status === "answered") return false
  return rec.shows < 2 && now - rec.at >= retryMs
}

export function inCooldown(state: AskState, now: number): boolean {
  return state.lastAskAt !== undefined && now - state.lastAskAt < ASK_COOLDOWN_MS
}

/** ¿Toca pedir la calificación (0–10)? Momento de valor, o 7 días de uso, o 3 recetas. */
export function ratingDue(state: AskState, ctx: AskContext): boolean {
  if (inCooldown(state, ctx.now)) return false
  if (!canShowAgain(state.rating, RATING_RETRY_MS, ctx.now)) return false
  const m = state.moments
  return Boolean(m.first_priced_recipe || m.first_pdf || m.cascade_recalc) || ctx.activeDays >= 7 || (ctx.recipeCount ?? 0) >= 3
}

function accountAgeDays(ctx: AskContext): number | null {
  if (!ctx.accountCreatedAt) return null
  return (ctx.now - new Date(ctx.accountCreatedAt).getTime()) / DAY_MS
}

function questionApplies(key: QuestionKey, state: AskState, ctx: AskContext): boolean {
  const age = accountAgeDays(ctx)
  const recipes = ctx.recipeCount
  switch (key) {
    case "open_feedback":
      return openFeedbackReady(ctx)
    case "improve":
      return ctx.planExpiringSoon
    case "blocker":
      return age !== null && age >= 3 && recipes === 0
    case "ocr_accuracy":
      return Boolean(state.moments.first_ocr)
    case "price_source":
      return Boolean(state.moments.first_ingredient)
    case "menu_size":
      return Boolean(state.moments.first_business)
    case "pain":
      return ctx.onboardingDone && age !== null && age <= 7
    case "team":
      return (recipes ?? 0) >= 5
    case "hours_saved":
      return age !== null && age >= 21 && (recipes ?? 0) >= 3
    case "price_reaction":
      return Boolean(state.moments.first_priced_recipe)
    case "pdf_use":
      return Boolean(state.moments.first_pdf)
    case "price_changes":
      return Boolean(state.moments.cascade_recalc)
    case "inventory_freq":
      return Boolean(state.moments.first_inventory_count)
    case "order_channel":
      return Boolean(state.moments.first_purchase_order)
    case "pos_system":
      return Boolean(state.moments.first_sales_import)
    case "menu_purpose":
      return Boolean(state.moments.first_menu)
    case "previous_tool":
      return ctx.activeDays >= 3 && (recipes ?? 0) >= 1
    case "found_us":
      return ctx.activeDays >= 2
    case "testimonial":
      return ctx.activeDays >= 14 || (age !== null && age >= 14 && ctx.activeDays >= 5)
  }
}

/**
 * ¿Ya usó la app lo suficiente para opinar? (pedido del dueño, docs/343: «hay que darle chance a
 * las personas a que utilicen la app antes de que pueda opinar… por lo menos unos 5 días»).
 * - Tiene al menos una receta propia (usó lo principal de la app), y
 * - 5 días distintos de uso en este aparato, o, para quien cambia de aparato, 2 horas de uso
 *   real (user_presence, en todos sus aparatos) con una cuenta de 7 días o más.
 */
export const OPEN_FEEDBACK_MIN_DAYS = 5
export const OPEN_FEEDBACK_MIN_SECONDS = 2 * 60 * 60
export const OPEN_FEEDBACK_MIN_AGE_DAYS = 7

export function openFeedbackReady(ctx: AskContext): boolean {
  if ((ctx.recipeCount ?? 0) < 1) return false
  if (ctx.activeDays >= OPEN_FEEDBACK_MIN_DAYS) return true
  const age = accountAgeDays(ctx)
  return (ctx.activeSeconds ?? 0) >= OPEN_FEEDBACK_MIN_SECONDS && age !== null && age >= OPEN_FEEDBACK_MIN_AGE_DAYS
}

/** Momento de valor del que habla cada pregunta (las que se hacen «en caliente»). */
const QUESTION_MOMENT: Partial<Record<QuestionKey, ValueMoment>> = {
  ocr_accuracy: "first_ocr",
  price_source: "first_ingredient",
  menu_size: "first_business",
  price_reaction: "first_priced_recipe",
  pdf_use: "first_pdf",
  price_changes: "cascade_recalc",
  inventory_freq: "first_inventory_count",
  order_channel: "first_purchase_order",
  pos_system: "first_sales_import",
  menu_purpose: "first_menu",
}

/** Una pregunta de momento de valor sigue «en caliente» estos días después del momento. */
export const FRESH_MOMENT_MS = 3 * DAY_MS

/**
 * ¿Esta pregunta va antes que la abierta? (docs/344, el dueño: «en medio de todas las preguntas,
 * tú decide dónde tenga sentido en contexto»).
 * - «improve»: el plan vence en días; es ahora o nunca.
 * - «blocker» y «pain»: son de los primeros días; después ya no aplican.
 * - Las de un momento de valor reciente (3 días): se entienden justo después de usar algo.
 * Todo lo demás (momentos viejos, perfil, testimonio, generales) va después de la abierta:
 * a quien ya usa la app, primero se le pregunta qué mejoraría.
 */
function goesBeforeOpenFeedback(key: QuestionKey, state: AskState, now: number): boolean {
  if (key === "improve" || key === "blocker" || key === "pain") return true
  const moment = QUESTION_MOMENT[key]
  const at = moment ? state.moments[moment] : undefined
  return typeof at === "number" && now - at <= FRESH_MOMENT_MS
}

/** La pregunta corta que toca ahora (o null). */
export function nextQuestion(state: AskState, ctx: AskContext): QuestionDef | null {
  if (inCooldown(state, ctx.now)) return null
  const ready = QUESTIONS.filter(
    (q) => canShowAgain(state.questions[q.key], QUESTION_RETRY_MS, ctx.now) && questionApplies(q.key, state, ctx),
  )
  const open = ready.find((q) => q.key === "open_feedback")
  if (open) return ready.find((q) => goesBeforeOpenFeedback(q.key, state, ctx.now)) ?? open
  return ready[0] ?? null
}

/**
 * ¿Toca la invitación final a la reseña pública? Ya respondió varias preguntas, no queda
 * ninguna que aplique ahora y no está en la pausa de 5 días. Igual para todos (docs/265).
 */
export function reviewInviteDue(state: AskState, ctx: AskContext): boolean {
  if (inCooldown(state, ctx.now)) return false
  const rec = state.reviewInvite
  if (rec && (rec.status === "answered" || rec.shows >= 2 || ctx.now - rec.at < REVIEW_INVITE_RETRY_MS)) return false
  const answered = Object.values(state.questions).filter((q) => q?.status === "answered").length
  if (answered < REVIEW_INVITE_MIN_ANSWERS) return false
  return nextQuestion(state, ctx) === null
}

/**
 * Invitación a invitar a un colega (pedido del dueño, docs/337): «después de unas 3–4 horas
 * de uso, un aviso que diga ¿estás disfrutando de GastroMetrics? ¿por qué no invitas a un
 * colega?, para que sepa desde temprano de Regala un mes, gana un mes».
 * - a las 3 horas de uso REAL (la encuesta por correo sale a las 4, docs/144: no coinciden);
 * - entra en la misma pausa de 5 días que las preguntas (una cosa a la vez);
 * - «Ahora no» la vuelve a ofrecer a los 30 días, como mucho 3 veces; «Invitar» la termina.
 */
export const REFERRAL_INVITE_ACTIVE_SECONDS = 3 * 60 * 60
export const REFERRAL_INVITE_RETRY_MS = 30 * DAY_MS
export const REFERRAL_INVITE_MAX_SHOWS = 3

export function referralInviteDue(state: AskState, ctx: AskContext): boolean {
  if (inCooldown(state, ctx.now)) return false
  if ((ctx.activeSeconds ?? 0) < REFERRAL_INVITE_ACTIVE_SECONDS) return false
  const rec = state.referralInvite
  if (rec && (rec.status === "answered" || rec.shows >= REFERRAL_INVITE_MAX_SHOWS || ctx.now - rec.at < REFERRAL_INVITE_RETRY_MS)) return false
  return true
}

/** Registra que se mostró y cómo terminó. */
export function recordAsk(state: AskState, target: "rating" | "review" | "referral" | QuestionKey, status: "answered" | "dismissed", now: number): AskState {
  const prev = target === "rating" ? state.rating : target === "review" ? state.reviewInvite : target === "referral" ? state.referralInvite : state.questions[target]
  const rec: AskRecord = { status, at: now, shows: (prev?.shows ?? 0) + 1 }
  if (target === "rating") return { ...state, lastAskAt: now, rating: rec }
  if (target === "review") return { ...state, lastAskAt: now, reviewInvite: rec }
  if (target === "referral") return { ...state, lastAskAt: now, referralInvite: rec }
  return { ...state, lastAskAt: now, questions: { ...state.questions, [target]: rec } }
}

export function recordMoment(state: AskState, moment: ValueMoment, now: number): AskState {
  if (state.moments[moment]) return state
  return { ...state, moments: { ...state.moments, [moment]: now } }
}

/** Tono del seguimiento según la nota (0–10, escala NPS). */
export function ratingBand(score: number): "low" | "mid" | "high" {
  return score <= 6 ? "low" : score <= 8 ? "mid" : "high"
}
