"use client"

/**
 * Barra de la bienvenida (docs/404): mientras la persona está en el paso 1 (Ingredientes) o el
 * paso 2 (Mis Recetas o la Ficha Técnica) de /bienvenida, abajo al centro dice en qué paso va y la
 * lleva al siguiente. Solo en esas pantallas y solo si se llegó desde la bienvenida.
 */

import { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { ArrowRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/contexts/language-context"
import { readOnboardingActive, type OnboardingStep } from "@/lib/onboarding"

const ROUTES: Record<OnboardingStep, string[]> = { 1: ["/ingredientes"], 2: ["/mis-recetas", "/ficha-tecnica"] }

export function OnboardingBar() {
  const { t } = useLanguage()
  const pathname = usePathname() ?? ""
  const [step, setStep] = useState<OnboardingStep | null>(null)

  useEffect(() => {
    const active = readOnboardingActive()
    setStep(active && ROUTES[active].some((r) => pathname === r || pathname.startsWith(r + "/")) ? active : null)
  }, [pathname])

  if (!step) return null
  return (
    <div className="fixed inset-x-0 bottom-3 z-40 flex justify-center px-3 pointer-events-none" data-onboarding-bar>
      <div className="pointer-events-auto flex w-full max-w-lg flex-col gap-2 rounded-xl border border-border bg-card p-3 shadow-lg sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">{t("welcome_step_of").replace("{n}", String(step))}</p>
          <p className="text-sm text-foreground">{t(step === 1 ? "welcome_bar_step1" : "welcome_bar_step2")}</p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button asChild variant="ghost" size="sm" className="flex-1 sm:flex-none">
            <Link href={`/bienvenida?paso=${step}`}>{t("welcome_back")}</Link>
          </Button>
          <Button asChild size="sm" className="flex-1 sm:flex-none">
            <Link href={step === 1 ? "/bienvenida?paso=2" : "/bienvenida?paso=listo"}>
              {t("welcome_next")}
              <ArrowRight className="ml-1 h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </div>
    </div>
  )
}
