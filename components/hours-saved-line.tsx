"use client"

/**
 * Horas ahorradas en Mi Plan → «Tu plan» (docs/372): sale de la respuesta de la persona a la
 * pregunta corta `hours_saved` y dice de dónde sale. Sin respuesta, «nada aún» o 0 horas: nada.
 */

import { useEffect, useState } from "react"
import { useLanguage } from "@/contexts/language-context"
import { formatDate } from "@/lib/date-format"

export interface HoursSavedData {
  answer: string | null
  perWeek: number | null
  hours: number | null
  since: string | null
}

export function HoursSavedLine({ data }: { data: HoursSavedData | null }) {
  const { t } = useLanguage()
  if (!data || !data.hours || !data.perWeek || !data.since) return null
  return (
    <p className="text-sm text-foreground" data-tour="plan-hours-saved">
      {t("plan_hours_saved_line")
        .replace("{perWeek}", String(data.perWeek))
        .replace("{hours}", String(data.hours))
        .replace("{date}", formatDate(data.since))}
    </p>
  )
}

/** Lee las horas de la persona con sesión (`GET /api/hours-saved/me`). */
export function useHoursSaved(): HoursSavedData | null {
  const [data, setData] = useState<HoursSavedData | null>(null)
  useEffect(() => {
    let alive = true
    fetch("/api/hours-saved/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => alive && j && setData(j))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])
  return data
}
