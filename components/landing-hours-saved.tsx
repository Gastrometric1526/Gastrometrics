"use client"

/**
 * Cifra pública de horas ahorradas (docs/372): el promedio de lo que responden las personas a
 * «¿Cuántas horas a la semana te ahorra GastroMetrics?». /api/hours-saved devuelve null hasta
 * tener 10 respuestas: antes de eso no se pinta nada (ni un hueco) y la portada no promete horas.
 */

import { useEffect, useState } from "react"
import { useLanguage } from "@/contexts/language-context"

export function LandingHoursSaved() {
  const { t } = useLanguage()
  const [data, setData] = useState<{ answers: number; avgPerWeek: number } | null>(null)

  useEffect(() => {
    let alive = true
    fetch("/api/hours-saved")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (alive && d && typeof d.avgPerWeek === "number" && typeof d.answers === "number") setData(d)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  if (!data) return null
  return (
    <p className="max-w-[1200px] mx-auto px-4 sm:px-6 md:px-10 text-center text-lg font-medium text-foreground text-pretty">
      {t("landing_hours_public").replace("{h}", String(data.avgPerWeek)).replace("{n}", String(data.answers))}
    </p>
  )
}
