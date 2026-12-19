"use client"

/**
 * Coordinador de las ventanas de invitación (pedido del dueño, docs/367), montado en
 * app/layout.tsx. Reemplaza la invitación a módulos de docs/269/297 y la ventana de referidos
 * que vivía en las preguntas cortas. Decide una vez por página, unos segundos después de
 * entrar: nunca encima de otra ventana, del tutorial guiado ni en la Vista previa de equipo.
 * Las reglas son puras (lib/invites.ts); el uso sale de los datos (lib/invite-usage.ts).
 */

import { useEffect, useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import { useAuth } from "@/contexts/auth-context"
import { useLanguage } from "@/contexts/language-context"
import { useNavigationItems } from "@/components/sidebar"
import { InviteDialog, type InviteView } from "@/components/invite-dialog"
import { REFERRAL_TOUR_HREF } from "@/components/feedback/referral-invite-dialog"
import { GmInvite, GmTeam } from "@/components/icons/gm-icons"
import { useModuleReveal } from "@/lib/module-reveal"
import { getCurrentPlan, getMinimumPlanForFeature, hasActiveMembership, hasFeatureAccess, useActiveMembership } from "@/lib/plan-access"
import { getCurrentPlanOverrides } from "@/lib/plan-overrides"
import { getPlanBySlug, getTeamInviteLimit } from "@/lib/plans"
import { usePlanStatus, type PlanStatus } from "@/lib/plan-status"
import { REFERRAL, rewardAction } from "@/lib/referrals"
import { JOURNEY_ROUTES, journeyControlsTours, readJourney } from "@/lib/journey"
import { NUDGE_ORDER } from "@/lib/module-nudge"
import { groupOf, pickInvite, recordResult, recordShown, referralRewardCopy, type InviteCandidate } from "@/lib/invites"
import { forgetUsageSnapshot, loadUsageSnapshot } from "@/lib/invite-usage"
import { loadInviteState, saveInviteState, syncInvitesOff, touchOff } from "@/lib/invite-store"
import { loadAskState, saveAskState } from "@/lib/feedback/ask-store"
import { recordAsk } from "@/lib/feedback/ask-rules"
import { ensureMyMembershipsLoaded, getMyMemberships } from "@/lib/storage/team"
import { getSupabaseBrowserClient } from "@/lib/supabase/client"
import { logActivity, type ActivityModule } from "@/lib/services/activity-log"
import { tourHref } from "@/lib/tour-links"
import { attentionClosed, claimAttention } from "@/lib/attention"
import type { TranslationKey } from "@/lib/i18n/translations"

const DIALOG_OPEN = '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [data-tour-overlay]'

/** A dónde lleva el botón de una función (docs/367). */
const FEATURE_TARGET: Record<string, string> = {
  merma: "/ingredientes",
  merma_custom: "/ingredientes",
  price_import: "/ingredientes",
  subrecipes: "/ficha-tecnica",
  allergens: "/ingredientes",
  recipe_pdf: "/mis-recetas",
}

/** Módulo del registro de actividad para medir la invitación (embudo de /admin). */
function activityModuleOf(c: InviteCandidate): ActivityModule {
  if (c.kind === "team") return "equipo"
  if (c.kind === "referral") return "plan"
  return (NUDGE_ORDER.find((m) => m.slug === c.group)?.module ?? "dashboard") as ActivityModule
}

function destinationOf(c: InviteCandidate): string {
  if (c.kind === "module") return c.href
  if (c.kind === "feature") return FEATURE_TARGET[c.key] ?? c.href
  if (c.kind === "team") return c.withPlan ? tourHref("equipo") : "/mi-plan#planes-grid"
  return REFERRAL_TOUR_HREF
}

function referralCopy(status: PlanStatus | null) {
  if (!status) return { copy: "none" as const, planName: "" }
  const action = rewardAction({ planSlug: status.planSlug, expiresAt: status.planExpiresAt, hasStripeSubscription: status.hasSubscription }, Date.now())
  return { copy: referralRewardCopy(action), planName: getPlanBySlug(status.planSlug).name }
}

export function InviteCoordinator() {
  const pathname = usePathname()
  const router = useRouter()
  const { t } = useLanguage()
  const { user } = useAuth()
  const items = useNavigationItems()
  const planStatus = usePlanStatus()
  const { active: previewActive } = useActiveMembership()
  const reveal = useModuleReveal({ disabled: previewActive })
  const [pick, setPick] = useState<InviteCandidate | null>(null)

  const onAppPage = !!pathname && JOURNEY_ROUTES.some((r) => pathname === r || pathname.startsWith(r + "/"))
  const availableKey = items
    .filter((i) => !i.locked && !reveal.hidden.has(i.href))
    .map((i) => i.href)
    .join("|")

  useEffect(() => {
    if (!user || previewActive || !onAppPage || pick) return
    if (journeyControlsTours(readJourney())) return
    let cancelled = false
    let tries = 0
    let timer: ReturnType<typeof setTimeout>
    const run = async () => {
      if (cancelled) return
      if (document.querySelector(DIALOG_OPEN)) {
        if (++tries < 12) timer = setTimeout(run, 5000)
        return
      }
      const state = loadInviteState(user.id, user.user_metadata?.gm_invites_off)
      if (state.allOff) return
      const ask = loadAskState(user.id)
      const [usage, activeSeconds] = await Promise.all([
        loadUsageSnapshot(user.id),
        Promise.resolve(getSupabaseBrowserClient().from("user_presence").select("total_active_seconds").eq("user_id", user.id).maybeSingle())
          .then(({ data }) => Number((data as { total_active_seconds?: number } | null)?.total_active_seconds ?? 0))
          .catch(() => null),
        ensureMyMembershipsLoaded().catch(() => undefined),
      ])
      if (cancelled) return
      const referral = ask.referralInvite
      const next = pickInvite(state, {
        now: Date.now(),
        usage,
        available: availableKey.split("|"),
        hasFeature: hasFeatureAccess,
        teamSeats: getTeamInviteLimit(getCurrentPlan(), getCurrentPlanOverrides().extraTeamSeats),
        isMember: hasActiveMembership() || getMyMemberships().length > 0,
        activeSeconds,
        askLastAt: ask.lastAskAt,
        referralDone: referral?.status === "answered" || (referral?.shows ?? 0) >= 3,
        referralLastShownAt: referral?.at,
      })
      if (!next || claimAttention("offer") !== "granted") return
      const now = Date.now()
      // Sin almacenamiento no se muestra, para no repetirla en cada página.
      if (!saveInviteState(user.id, recordShown(state, next, now))) return
      // Pausa compartida con las preguntas cortas, en los dos sentidos.
      saveAskState(user.id, { ...ask, lastAskAt: now })
      setPick(next)
      logActivity({ user: { id: user.id, email: user.email ?? "" }, businessId: null, module: activityModuleOf(next), action: "nudge_shown", metadata: { invite: next.kind, key: next.kind === "feature" ? next.key : undefined } })
    }
    timer = setTimeout(run, 8000)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
    // Se decide una vez por página; `pick` evita volver a decidir con la ventana abierta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, previewActive, onAppPage, pathname, availableKey])

  if (!pick || !user) return null

  const titleOfGroup = (group: string) => {
    if (group === "equipo") return t("invite_group_equipo")
    if (group === "referidos") return t("invite_group_referidos")
    const href = NUDGE_ORDER.find((m) => m.slug === group)?.href
    return items.find((i) => i.href === href)?.title ?? group
  }

  const view = ((): InviteView | null => {
    const never = t("invite_never_about").replace("{x}", titleOfGroup(groupOf(pick)))
    if (pick.kind === "module") {
      const item = items.find((i) => i.href === pick.href)
      if (!item) return null
      return {
        icon: item.icon,
        title: t("nudge_title").replace("{module}", item.title),
        description: t(`nudge_why_${pick.slug}` as TranslationKey),
        note: pick.opened ? t("nudge_opened_not_used") : t("nudge_never"),
        cta: pick.opened ? t(`nudge_first_${pick.slug}` as TranslationKey) : t("nudge_open").replace("{module}", item.title),
        never,
      }
    }
    if (pick.kind === "feature") {
      const parentHref = NUDGE_ORDER.find((m) => m.slug === pick.group)?.href
      const item = items.find((i) => i.href === parentHref)
      if (!item) return null
      return {
        icon: item.icon,
        title: t(`invite_feat_${pick.key}_title` as TranslationKey),
        description: t(`invite_feat_${pick.key}_desc` as TranslationKey),
        cta: t(`invite_feat_${pick.key}_cta` as TranslationKey),
        never,
      }
    }
    if (pick.kind === "team") {
      if (pick.withPlan) {
        return {
          icon: GmTeam,
          title: t("invite_team_title"),
          description: t("invite_team_desc"),
          chip: pick.seatsLeft === 1 ? t("invite_team_seats_one") : t("invite_team_seats").replace("{n}", String(pick.seatsLeft)),
          cta: t("invite_team_cta"),
          never,
        }
      }
      const plan = getMinimumPlanForFeature("team")
      return {
        icon: GmTeam,
        title: t("invite_team_upsell_title"),
        description: t("invite_team_upsell_desc"),
        chip: plan ? t("invite_team_upsell_chip").replace("{plan}", plan.name) : undefined,
        cta: t("invite_team_upsell_cta"),
        never,
      }
    }
    const { copy, planName } = referralCopy(planStatus)
    return {
      icon: GmInvite,
      title: t("invite_ref_title"),
      description: t(`invite_ref_desc_${copy}` as TranslationKey).replace("{plan}", planName),
      chip: copy === "none" ? undefined : t("invite_ref_chip").replace("{max}", String(REFERRAL.maxRewardsPerYear)),
      cta: t("referral_invite_cta"),
      never,
    }
  })()
  if (!view) return null

  const finish = (result: "opened" | "later" | "never") => {
    attentionClosed(result !== "opened")
    const current = loadInviteState(user.id, user.user_metadata?.gm_invites_off)
    let next = recordResult(current, pick, result)
    const offChanged = next.off.length !== current.off.length
    if (offChanged) next = touchOff(next)
    saveInviteState(user.id, next)
    if (offChanged) void syncInvitesOff(next, user.user_metadata?.gm_invites_off)
    // Referidos: mismo registro que la ventana vieja, para que la calificación (docs/361) y
    // las 3 veces sigan contando igual.
    if (pick.kind === "referral") {
      const ask = loadAskState(user.id)
      saveAskState(user.id, recordAsk(ask, "referral", result === "opened" ? "answered" : "dismissed", Date.now()))
    }
    if (result === "opened") {
      forgetUsageSnapshot(user.id)
      logActivity({ user: { id: user.id, email: user.email ?? "" }, businessId: null, module: activityModuleOf(pick), action: "nudge_opened", metadata: { invite: pick.kind } })
      router.push(destinationOf(pick))
    }
    setPick(null)
  }

  return <InviteDialog view={view} onOpen={() => finish("opened")} onLater={() => finish("later")} onNever={() => finish("never")} />
}
