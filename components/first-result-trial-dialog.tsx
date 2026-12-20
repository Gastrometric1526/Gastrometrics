"use client"

/**
 * Prueba de 14 días después del primer resultado (docs/457, decisión del dueño): cuando la cuenta
 * ya tiene su primera receta con costo, se le ofrece una vez el plan más adecuado, sin tarjeta.
 * Es una oferta («offer» en `lib/attention.ts`): sale sola, con «Ahora no», y como mucho 2 veces
 * con 7 días entre una y otra.
 */
import { useEffect, useState } from "react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { useAuth } from "@/contexts/auth-context"
import { useLanguage } from "@/contexts/language-context"
import { useToast } from "@/hooks/use-toast"
import { getLocalizedPlan, getPlanBySlug } from "@/lib/plans"
import { setCurrentPlanSlug, useActiveMembership } from "@/lib/plan-access"
import { attentionClosed, claimAttention } from "@/lib/attention"
import { formatDate } from "@/lib/date-format"

const AGAIN_MS = 7 * 24 * 3_600_000
const MAX_TIMES = 2

function storageKey(userId: string) {
  return `gm_trial_offer:${userId}`
}

export function trialOfferDue(raw: string | null, invitesRaw: string | null, now: number): boolean {
  try {
    if (invitesRaw && JSON.parse(invitesRaw)?.allOff) return false
  } catch {}
  if (!raw) return true
  try {
    const s = JSON.parse(raw) as { times?: number; lastAt?: number; done?: boolean }
    if (s.done) return false
    if ((s.times ?? 0) >= MAX_TIMES) return false
    return now - (s.lastAt ?? 0) >= AGAIN_MS
  } catch {
    return true
  }
}

export function FirstResultTrialDialog() {
  const { user } = useAuth()
  const { member } = useActiveMembership()
  const { t, language } = useLanguage()
  const { toast } = useToast()
  const [planSlug, setPlanSlug] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const userId = user?.id ?? null

  useEffect(() => {
    if (!userId || member) return
    let raw: string | null = null
    let invites: string | null = null
    try {
      raw = localStorage.getItem(storageKey(userId))
      invites = localStorage.getItem(`gm_invites:${userId}`)
    } catch {}
    if (!trialOfferDue(raw, invites, Date.now())) return
    let cancelled = false
    const id = setTimeout(() => {
      fetch("/api/plan/trial")
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (cancelled || !j?.eligible || !j.planSlug) return
          if (claimAttention("offer") !== "granted") return
          setPlanSlug(j.planSlug)
          setOpen(true)
          try {
            const prev = raw ? (JSON.parse(raw) as { times?: number }) : {}
            localStorage.setItem(storageKey(userId), JSON.stringify({ times: (prev.times ?? 0) + 1, lastAt: Date.now() }))
          } catch {}
        })
        .catch(() => undefined)
    }, 4000)
    return () => {
      cancelled = true
      clearTimeout(id)
    }
  }, [userId, member])

  const plan = planSlug ? getPlanBySlug(planSlug) : undefined
  const planName = plan ? getLocalizedPlan(plan, language).name : ""

  const close = (dismissed: boolean) => {
    setOpen(false)
    attentionClosed(dismissed)
  }

  const start = async () => {
    setBusy(true)
    const res = await fetch("/api/plan/trial", { method: "POST" }).catch(() => null)
    const data = await res?.json().catch(() => null)
    setBusy(false)
    if (!res?.ok || !data?.planSlug) {
      toast({ title: t("trial_error"), variant: "destructive" })
      return
    }
    try {
      if (userId) localStorage.setItem(storageKey(userId), JSON.stringify({ done: true }))
    } catch {}
    setCurrentPlanSlug(data.planSlug)
    close(false)
    toast({ title: t("trial_started_title"), description: t("trial_started_desc").replace("{plan}", planName).replace("{date}", formatDate(data.expiresAt)) })
    // El plan nuevo abre módulos en el menú: se recarga para leerlo del servidor.
    setTimeout(() => window.location.reload(), 1200)
  }

  if (!plan) return null
  return (
    <Dialog open={open} onOpenChange={(o) => (o ? setOpen(true) : close(true))}>
      <DialogContent className="sm:max-w-md" data-testid="first-result-trial">
        <DialogHeader>
          <DialogTitle>{t("trial_offer_title")}</DialogTitle>
          <DialogDescription>{t("trial_offer_body").replace("{plan}", planName)}</DialogDescription>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">{t("trial_offer_fine")}</p>
        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
          <Button variant="outline" onClick={() => close(true)} disabled={busy}>
            {t("trial_offer_later")}
          </Button>
          <Button onClick={start} disabled={busy}>
            {t("trial_offer_start")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
