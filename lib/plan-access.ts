// Control de acceso por plan de suscripcion. La fuente de verdad real es la tabla
// account_plans en Supabase (ver supabase/migrations/0004_account_plans.sql) — el
// cliente NO puede escribirla directo (RLS solo permite leer la propia fila), así
// que el slug que devuelve getCurrentPlanSlug() de aquí abajo es un CACHÉ local
// (localStorage) que contexts/auth-context.tsx sincroniza desde account_plans justo
// después de resolver la sesión, para que las ~20 pantallas que ya llaman a
// hasFeatureAccess()/getCurrentPlan() de forma síncrona durante el render (patrón
// usado en toda la app, ver useFeatureAccess más abajo) no tuvieran que reescribirse
// a async. setCurrentPlanSlug() sigue existiendo para actualizar ESE caché al
// instante después de que el servidor ya confirmó el cambio real (ver
// app/api/plan/set-free/route.ts, app/api/plan/dev-account/route.ts,
// app/api/checkout/session/route.ts) — nunca es, por sí sola, lo que otorga el plan.
//
// Un solo plan por cuenta (no por negocio): la tabla de precios del dueno del
// proyecto gatea "hasta N negocios" y "hasta N usuarios" a nivel de cuenta, no
// por negocio individual.

import { useEffect, useState } from "react"
import { plans, getPlanBySlug, getBusinessCreationLimit, type Plan, type FeatureKey } from "./plans"
import { getActivePreviewMember, TEAM_PREVIEW_EVENT } from "./storage/team-preview"
import { getMyMemberships } from "./storage/team"
import { getCurrentPlanOverrides } from "./plan-overrides"
import type { TeamMember } from "@/types/team"
import { effectiveMemberFeatures, planFeaturesFor } from "./team-access"
import { memberHasPart, type TeamPart, type TeamPdfKind } from "./team-parts"

const PLAN_STORAGE_KEY = "current_plan_slug"
const PLAN_CHANGE_EVENT = "planChanged"
const DEFAULT_PLAN_SLUG = "foodie"

// Ficha Técnica, Mis Recetas e Ingredientes están disponibles en todos los planes
// (incluido Foodie gratis) — nunca aparecen en Plan.unlockedFeatures. Solo se vuelven
// restringibles de verdad durante una vista previa de Equipo (ver abajo), donde el
// dueño de la cuenta sí puede desmarcarlas para una persona específica.
const DEFAULT_ALWAYS_ON_FEATURES: FeatureKey[] = ["recipes", "ingredients", "pdf_export"]

export function getCurrentPlanSlug(): string {
  if (typeof window === "undefined") return DEFAULT_PLAN_SLUG
  return localStorage.getItem(PLAN_STORAGE_KEY) || DEFAULT_PLAN_SLUG
}

export function getCurrentPlan(): Plan {
  return getPlanBySlug(getCurrentPlanSlug())
}

export function setCurrentPlanSlug(slug: string): void {
  if (typeof window === "undefined") return
  localStorage.setItem(PLAN_STORAGE_KEY, slug)
  window.dispatchEvent(new CustomEvent(PLAN_CHANGE_EVENT, { detail: slug }))
}

// Resuelve qué TeamMember (si alguno) debe gobernar el acceso de la sesión ACTUAL,
// en vez del plan real de la cuenta: primero la "Vista previa" que el propio dueño
// puede activar para probar antes de invitar (ver lib/storage/team-preview.ts); si no
// hay ninguna activa, la primera fila real de team_members donde YO soy el invitado
// (getMyMemberships(), poblada al iniciar sesión — ver contexts/auth-context.tsx). Con
// esto, la sesión real de una persona invitada queda tan restringida como ya lo
// mostraba la Vista previa del dueño — antes de esto, solo la simulación del dueño
// respetaba allowedFeatures/pdfAccess; la sesión real del invitado no pasaba por acá.
//
// Límite conocido y aceptado: si la misma persona es dueña de su propia cuenta Y
// además fue invitada como miembro restringido en otra cuenta, esta función no
// distingue en cuál de las dos está — usa la primera membresía real que tenga, igual
// de global que la propia Vista previa (tampoco depende de qué negocio se esté
// viendo). Caso real pero poco común; documentado, no una limitación silenciosa.
function getActiveMembership(): TeamMember | null {
  const preview = getActivePreviewMember()
  if (preview) return preview
  // Una membresía cuyo dueño ya no tiene Equipo en su plan no se aplica (docs/236): la
  // persona vuelve a ser solo su propia cuenta, con su propio plan. Al volver el dueño a un
  // plan con Equipo, la misma fila vuelve a aplicarse con sus permisos de antes.
  const mine = getMyMemberships().filter((m) => m.ownerTeamActive !== false)
  return mine.length > 0 ? mine[0] : null
}

function isFeatureAllowedForMember(member: TeamMember, feature: FeatureKey): boolean {
  // El acceso a PDF administrativo (costos y márgenes) de una persona invitada se
  // configura aparte, en su propio control de 3 niveles (pdfAccess), no en la lista
  // de herramientas — se traduce acá al mismo FeatureKey que ya usan los puntos
  // reales de exportación (ver components/recipe-pdf-export-dialog.tsx, app/menus).
  if (feature === "pdf_admin") return member.pdfAccess === "administrativo"
  // "cliente" y "administrativo" pueden exportar algo (empleado/normal, o los tres
  // tipos respectivamente); "ninguno" no puede exportar ningún PDF de receta.
  if (feature === "pdf_export") return member.pdfAccess !== "ninguno"
  // OCR (docs/153): un invitado trabaja dentro del plan del dueño (Sous Chef o más, que
  // ya los incluye). Fotos sin límite; actualizar precios, si puede editar ingredientes.
  const features = effectiveMemberFeatures(member.allowedFeatures)
  // Nunca más de lo que incluye el plan del dueño (docs/236): si baja de plan, sus
  // invitados pierden lo que el plan nuevo ya no trae, aunque se les hubiera asignado.
  if (member.ownerPlanSlug) {
    const ownerPlan = getPlanBySlug(member.ownerPlanSlug)
    const check = feature === "price_import" ? "ingredients" : feature
    if (!DEFAULT_ALWAYS_ON_FEATURES.includes(check) && !planUnlocks(ownerPlan, check)) return false
  }
  if (feature === "price_import") return features.includes("ingredients")
  // Merma personalizada (docs/272): se da con el mismo permiso «merma» de Equipo; el plan del
  // dueño ya se revisó arriba (tiene que incluir «merma_custom», desde Home Cook).
  if (feature === "merma_custom") return features.includes("merma")
  // docs/457: el POS profesional y los encargos van con el permiso «POS» de Equipo (el plan del
  // dueño ya se revisó arriba).
  if (feature === "pos_pro" || feature === "bookings") return features.includes("pos")
  return features.includes(feature)
}

// BUG CORREGIDO / feature nueva: el panel de Equipo (/equipo) guardaba a qué
// herramientas tenía acceso cada persona invitada, pero nada en la app leía nunca ese
// permiso — sin backend real no existe una sesión separada para cada invitado que
// pudiera aplicarlo. Este chequeo central ahora consulta primero si hay una membresía
// activa (Vista previa del dueño, o la sesión real de un invitado — ver
// getActiveMembership arriba) y, si la hay, la respuesta depende ÚNICAMENTE de lo que
// esa persona tiene permitido — ignora el plan real de la cuenta. Sin ninguna
// membresía activa (el caso de todos los días, el dueño de la cuenta usando su propia
// sesión), el comportamiento es exactamente el de antes.
/** ¿Es la sesión de un invitado o la Vista previa de Equipo? (el tutorial guiado no corre ahí, docs/221) */
export function hasActiveMembership(): boolean {
  return getActiveMembership() !== null
}

/** Negocio del invitado («dashboard» = todos los del dueño), o null si no es invitado. */
export function getActiveMemberScope(): string | null {
  return getActiveMembership()?.scope ?? null
}

export function hasFeatureAccess(feature: FeatureKey): boolean {
  const member = getActiveMembership()
  if (member) return isFeatureAllowedForMember(member, feature)
  if (DEFAULT_ALWAYS_ON_FEATURES.includes(feature)) return true
  return planUnlocks(getCurrentPlan(), feature)
}

// MEP e historial de ventas se desbloquean con lo mismo que antes (docs/216).
function planUnlocks(plan: Plan, feature: FeatureKey): boolean {
  return planFeaturesFor(feature).some((f) => plan.unlockedFeatures.includes(f))
}

// Para que cada pantalla bloqueada muestre el mensaje correcto: "tu plan no lo
// incluye" (FeatureLockedPage, con CTA a planes) vs. "el administrador de tu cuenta lo
// desactivó para ti" (AdminRestrictedPage, con instrucción de contactarlo) — son
// causas distintas y confundirlas sería un mensaje falso en cualquiera de los dos
// casos. Devuelve null cuando sí hay acceso (nada que explicar).
export function getAccessBlockReason(feature: FeatureKey): "plan" | "admin" | null {
  const member = getActiveMembership()
  if (member) return isFeatureAllowedForMember(member, feature) ? null : "admin"
  if (DEFAULT_ALWAYS_ON_FEATURES.includes(feature)) return null
  return planUnlocks(getCurrentPlan(), feature) ? null : "plan"
}

// Límite para crear negocios nuevos; retención y bloqueos antiguos son independientes.
// Suma lo que /admin le haya cedido de más a esta cuenta puntual (ver
// lib/plan-overrides.ts y supabase/migrations/0019_account_overrides.sql) — por
// encima del límite base de su plan, no en vez de él.
export function getMaxBusinesses(): number {
  return getBusinessCreationLimit(getCurrentPlan(), getCurrentPlanOverrides().extraBusinesses)
}

export function getMaxUsers(): number {
  return getCurrentPlan().maxUsers
}

// Primer plan (en el orden de lib/plans.ts) que desbloquea una funcion dada —
// usado para armar el CTA "Actualiza a {plan}" en las pantallas bloqueadas.
export function getMinimumPlanForFeature(feature: FeatureKey): Plan | null {
  return plans.find((p) => planUnlocks(p, feature) && !p.comingSoon) || null
}

// BUG CORREGIDO (ver docs/33): las paginas gateadas llamaban hasFeatureAccess()
// directo durante el render. En el servidor (SSR/build estatico) no existe
// localStorage, asi que getCurrentPlanSlug() ahi siempre devuelve "foodie" — pero
// en el navegador, apenas hidrata, lee el plan REAL guardado. Si esos dos
// resultados no coinciden (cualquier plan pago), el HTML que React hidrata no
// coincide con lo que el servidor mando, y React tira "Hydration failed"
// (confirmado en vivo: /menus con plan Sous Chef reventaba al cargar). Este hook
// devuelve `null` mientras el componente todavia no termino de montar en el
// cliente — exactamente el mismo patron que `authChecked` en contexts/auth-context.tsx
// — para que el primer render del cliente coincida con el del servidor, y solo
// despues de eso se revele el resultado real.
export function useFeatureAccess(feature: FeatureKey): boolean | null {
  const [mounted, setMounted] = useState(false)
  // Re-renderiza cuando se activa/desactiva una vista previa de Equipo (ver
  // lib/storage/team-preview.ts) para que el resultado cambie al instante en toda la
  // app sin necesitar recargar la página — mismo patrón que "planChanged" más abajo.
  const [, forceUpdate] = useState(0)
  useEffect(() => {
    setMounted(true)
    const onPreviewChange = () => forceUpdate((n) => n + 1)
    window.addEventListener(TEAM_PREVIEW_EVENT, onPreviewChange)
    return () => window.removeEventListener(TEAM_PREVIEW_EVENT, onPreviewChange)
  }, [])
  if (!mounted) return null
  return hasFeatureAccess(feature)
}

/**
 * Partes de un módulo (docs/303): el dueño las tiene todas; un invitado, las que le marcaron
 * en Equipo (lib/team-parts.ts). Además tiene que tener el módulo.
 */
export function hasPart(part: TeamPart): boolean {
  const member = getActiveMembership()
  if (!member) return true
  return memberHasPart(member.allowedFeatures, part)
}

/**
 * PDF por tipo (docs/303): el nivel de siempre (`pdf_export` para el cliente, `pdf_admin`
 * administrativo) y, para un invitado, que tenga ese tipo de PDF marcado en Equipo.
 */
export function hasPdfAccess(kind: TeamPdfKind, level: "export" | "admin"): boolean {
  if (!hasFeatureAccess(level === "admin" ? "pdf_admin" : "pdf_export")) return false
  const member = getActiveMembership()
  return !member || memberHasPart(member.allowedFeatures, `pdf.${kind}`)
}

function useAccessCheck<T>(check: () => T): T | null {
  const [mounted, setMounted] = useState(false)
  const [, forceUpdate] = useState(0)
  useEffect(() => {
    setMounted(true)
    const onPreviewChange = () => forceUpdate((n) => n + 1)
    window.addEventListener(TEAM_PREVIEW_EVENT, onPreviewChange)
    return () => window.removeEventListener(TEAM_PREVIEW_EVENT, onPreviewChange)
  }, [])
  if (!mounted) return null
  return check()
}

export function usePart(part: TeamPart): boolean | null {
  return useAccessCheck(() => hasPart(part))
}

export function usePdfAccess(kind: TeamPdfKind, level: "export" | "admin"): boolean | null {
  return useAccessCheck(() => hasPdfAccess(kind, level))
}

// Mismo patron de hidratacion que useFeatureAccess de arriba, para /planes: necesita
// saber el slug real del plan actual (para mostrar "Plan actual" y decidir el CTA de
// cada tarjeta) sin volver a caer en el mismo bug de hidratacion.
export function useCurrentPlanSlug(): string | null {
  const [mounted, setMounted] = useState(false)
  const [, forceUpdate] = useState(0)
  useEffect(() => {
    setMounted(true)
    const onPlanChanged = () => forceUpdate((n) => n + 1)
    window.addEventListener(PLAN_CHANGE_EVENT, onPlanChanged)
    return () => window.removeEventListener(PLAN_CHANGE_EVENT, onPlanChanged)
  }, [])
  if (!mounted) return null
  return getCurrentPlanSlug()
}

// Mismo patrón de hidratación e igual forma que useTeamPreview() de abajo, pero
// cubriendo también la sesión REAL de un invitado (no solo la simulación del dueño) —
// ver getActiveMembership más arriba. Úsalo en vez de useTeamPreview() en cualquier
// lugar que hoy filtre navegación/pantallas según allowedFeatures/scope, para que un
// invitado real quede tan restringido como ya lo estaba la Vista previa. Sigue
// existiendo useTeamPreview() por separado para el banner de Vista previa
// (components/team-preview-banner.tsx), que sí debe distinguir "estoy simulando"
// de "soy realmente un invitado".
export function useActiveMembership() {
  const [mounted, setMounted] = useState(false)
  const [, forceUpdate] = useState(0)
  useEffect(() => {
    setMounted(true)
    const onPreviewChange = () => forceUpdate((n) => n + 1)
    window.addEventListener(TEAM_PREVIEW_EVENT, onPreviewChange)
    return () => window.removeEventListener(TEAM_PREVIEW_EVENT, onPreviewChange)
  }, [])
  if (!mounted) return { active: false, member: null } as const
  const member = getActiveMembership()
  return { active: !!member, member } as const
}

// Estado de la vista previa de Equipo, con el mismo patrón de hidratación — usado por
// el banner permanente (components/team-preview-banner.tsx), el sidebar (para filtrar
// navegación) y las pantallas de Dashboard/negocio (para exigir el alcance correcto).
export function useTeamPreview() {
  const [mounted, setMounted] = useState(false)
  const [, forceUpdate] = useState(0)
  useEffect(() => {
    setMounted(true)
    const onPreviewChange = () => forceUpdate((n) => n + 1)
    window.addEventListener(TEAM_PREVIEW_EVENT, onPreviewChange)
    return () => window.removeEventListener(TEAM_PREVIEW_EVENT, onPreviewChange)
  }, [])
  if (!mounted) return { active: false, member: null } as const
  const member = getActivePreviewMember()
  return { active: !!member, member } as const
}
