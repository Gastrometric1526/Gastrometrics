"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Sparkles, Lock, PartyPopper } from "lucide-react"
import { PageTour, type TourStep } from "@/components/page-tour"
import { useLanguage } from "@/contexts/language-context"
import { useModuleReveal } from "@/lib/module-reveal"
import { getPlanBySlug, plans } from "@/lib/plans"
import { useAuth } from "@/contexts/auth-context"
import { useActiveMembership, useCurrentPlanSlug } from "@/lib/plan-access"
import { gainedCapabilities } from "@/lib/plan-capabilities"
import { planTourPendingKey, planTourDoneKey, planTourModules } from "@/lib/plan-tour"

interface PendingPlanTour {
  ownerId: string
  requestedAt: number
  id: string
  from: string
  to: string
}

function readPending(ownerId: string, currentPlan: string | null): PendingPlanTour | null {
  try {
    if (!currentPlan) return null
    const raw = localStorage.getItem(planTourPendingKey(ownerId))
    if (!raw) return null
    const parsed = JSON.parse(raw)
    // A previous explicit request can survive a reload, not indefinitely.
    const age = Date.now() - parsed?.requestedAt
    if (parsed?.ownerId !== ownerId || !Number.isFinite(age) || age < 0 || age > 15 * 60_000 ||
        typeof parsed.id !== "string" || !parsed.id ||
        parsed.to !== currentPlan || !plans.some(plan => plan.slug === parsed.from) ||
        !plans.some(plan => plan.slug === parsed.to) || localStorage.getItem(planTourDoneKey(ownerId, parsed.id))) return null
    return parsed
  } catch {
    return null
  }
}

/**
 * Tutorial del plan nuevo (docs/157). Sale en el Dashboard cuando la persona toca «Ver qué
 * cambió» en el aviso de cambio de plan (components/plan-change-notice-dialog.tsx, docs/436). Recorre el menú lateral señalando cada módulo con algo nuevo y, para los que
 * todavía no aparecen porque la cuenta no tiene suficientes recetas (lib/module-reveal.ts),
 * explica cuándo se van a desbloquear en vez de señalar algo que no está. Al bajar de
 * plan, explica que los datos se conservan.
 *
 * La persona ya eligió «Ver qué cambió». No depende del antiguo tutorial automático
 * de bienvenida. La solicitud pendiente solo vale para esa cuenta y su plan actual.
 */
export function PlanTour() {
  const { user } = useAuth()
  const { active: isMember } = useActiveMembership()
  return user && !isMember ? <OwnerPlanTour key={user.id} ownerId={user.id} /> : null
}

function OwnerPlanTour({ ownerId }: { ownerId: string }) {
  const { t, language } = useLanguage()
  const currentPlan = useCurrentPlanSlug()
  const reveal = useModuleReveal()
  const [pending, setPending] = useState<PendingPlanTour | null>(null)
  const activeRef = useRef(false)
  const stopTour = () => {
    if (!activeRef.current) return
    activeRef.current = false
    window.dispatchEvent(new CustomEvent("gm:tour", { detail: { active: false } }))
  }
  // Restore the sidebar if access/plan/account changes mid-tour, when onClose will
  // not run because the old PageTour is unmounted rather than dismissed.
  useEffect(() => () => stopTour(), [pending?.id, currentPlan])

  useEffect(() => {
    const check = () => setPending(readPending(ownerId, currentPlan))
    const requested = (event: Event) => {
      if ((event as CustomEvent<{ ownerId?: string }>).detail?.ownerId === ownerId) check()
    }
    check()
    window.addEventListener("gm:plan-tour", requested)
    return () => window.removeEventListener("gm:plan-tour", requested)
  }, [ownerId, currentPlan])

  const steps = useMemo<TourStep[] | null>(() => {
    if (!pending || !reveal.ready) return null
    const toPlan = getPlanBySlug(pending.to)
    const gained = gainedCapabilities(pending.from, pending.to, language)
    const modules = planTourModules(gained, reveal.recipeCount, reveal.showingAll)
    const isUpgrade = gained.length > 0

    const list: TourStep[] = [
      {
        id: "plan-intro",
        title: t("plan_tour_intro_title").replace("{plan}", toPlan.name),
        description: isUpgrade ? t("plan_tour_intro_desc_upgrade") : t("plan_tour_intro_desc_downgrade"),
        selector: null,
        icon: Sparkles,
      },
    ]

    for (const mod of modules) {
      const what = mod.labels.join(" · ")
      list.push(
        mod.waiting
          ? {
              id: `plan-${mod.href}`,
              title: t(mod.navKey as any),
              description: `${what}. ${t("plan_tour_module_waiting")
                .replace("{n}", String(mod.stage))
                .replace("{count}", String(reveal.recipeCount))}`,
              selector: null,
              icon: Lock,
            }
          : {
              id: `plan-${mod.href}`,
              title: t(mod.navKey as any),
              description: `${what}. ${t("plan_tour_module_ready")}`,
              selector: `[data-tour="nav-${mod.href}"]`,
            },
      )
    }

    const waiting = modules.filter((m) => m.waiting)
    const nextStage = waiting.length > 0 ? Math.min(...waiting.map((m) => m.stage)) : 0
    list.push({
      id: "plan-done",
      title: t("plan_tour_done_title"),
      description:
        waiting.length > 0
          ? t("plan_tour_done_desc_waiting").replace("{n}", String(Math.max(nextStage - reveal.recipeCount, 1)))
          : isUpgrade
            ? t("plan_tour_done_desc")
            : t("plan_tour_done_desc_downgrade"),
      selector: null,
      icon: PartyPopper,
    })
    return list
  }, [pending, reveal.ready, reveal.recipeCount, reveal.showingAll, language, t])

  if (!pending || pending.to !== currentPlan || !steps) return null

  return (
    <PageTour
      key={pending.id}
      steps={steps}
      storageKey={planTourDoneKey(ownerId, pending.id)}
      // Lo abre un cambio de plan: sale aunque el tutorial guiado esté activo (docs/221).
      ignoreJourney
      asked
      startDelay={500}
      finishLabel={t("plan_tour_finish")}
      onStart={() => {
        activeRef.current = true
        window.dispatchEvent(new CustomEvent("gm:tour", { detail: { active: true } }))
      }}
      onClose={() => {
        stopTour()
        try {
          localStorage.removeItem(planTourPendingKey(ownerId))
        } catch {
          /* nada que limpiar */
        }
        setPending(null)
      }}
      onStepChange={(step) =>
        window.dispatchEvent(new CustomEvent("gm:tour:step", { detail: { selector: step.selector } }))
      }
    />
  )
}
