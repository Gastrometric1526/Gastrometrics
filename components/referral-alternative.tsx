"use client"

/**
 * «Regala un mes, gana un mes» como alternativa a pagar (pedido del dueño, docs/361): sale
 * donde una función pide un plan mayor (components/feature-locked.tsx). El premio es Chef
 * Ejecutivo, que incluye todo, así que siempre sirve. Lleva al tutorial de Invita en Mi Plan
 * (REFERRAL_TOUR_HREF). No sale a un invitado de un equipo: la cuenta no es suya.
 */

import Link from "next/link"
import { GmInvite } from "@/components/icons/gm-icons"
import { REFERRAL_TOUR_HREF } from "@/components/feedback/referral-invite-dialog"
import { useLanguage } from "@/contexts/language-context"
import { useActiveMembership } from "@/lib/plan-access"
import { cn } from "@/lib/utils"

export function ReferralAlternative({ compact = false }: { compact?: boolean }) {
  const { t } = useLanguage()
  const { active: isTeamMember } = useActiveMembership()
  if (isTeamMember) return null
  return (
    <div
      data-testid="referral-alternative"
      className={cn("flex items-start gap-2 rounded-lg bg-primary/5 text-left", compact ? "max-w-sm p-2.5 text-xs" : "w-full p-3 text-sm")}
    >
      <GmInvite className={cn("shrink-0 text-primary", compact ? "mt-0.5 h-4 w-4" : "mt-0.5 h-5 w-5")} aria-hidden />
      <span className="space-y-1">
        <span className="block text-muted-foreground">{t("referral_alt_text")}</span>
        <Link href={REFERRAL_TOUR_HREF} className="font-medium text-primary underline-offset-4 hover:underline">
          {t("invita_title")}
        </Link>
      </span>
    </div>
  )
}
