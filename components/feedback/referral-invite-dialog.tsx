/**
 * Enlace al tutorial de «Regala un mes, gana un mes» (docs/337). La ventana que lo ofrecía a
 * las 3 horas de uso ahora la decide el coordinador de invitaciones
 * (components/invite-coordinator.tsx, docs/367); este enlace lo usan esa ventana, la
 * calificación y la alternativa de referidos.
 */

import { tourHref } from "@/lib/tour-links"

/** Tutorial de Mi Plan solo con los pasos de «Regala un mes, gana un mes». */
export const REFERRAL_TOUR_HREF = `${tourHref("mi-plan")}&desde=invita`
