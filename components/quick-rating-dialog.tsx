"use client"

/**
 * Calificación dentro de la app (docs/145, rehecha en docs/173).
 *
 * Cuándo sale lo decide components/feedback/feedback-orchestrator.tsx: en el Dashboard,
 * después de un momento de valor (primera receta con costo, primer PDF, un cambio de precio
 * que recalculó varias recetas) o a los 7 días de uso o con 3 recetas; como mucho una
 * pregunta cada 5 días.
 *
 * Flujo (sin filtrar quién opina en público, como exigen Trustpilot y Google):
 * 1. «¿Qué tan probable es que recomiendes Gastrometrics?» (0–10, escala NPS).
 * 2. Seguimiento según la nota: 0–6 «¿qué te está costando o qué mejoramos?»,
 *    7–8 «¿qué te falta para que sea excelente?», 9–10 «¿qué es lo que más te sirve?»;
 *    casilla de permiso para mostrar el comentario en el sitio.
 * 3. A TODOS por igual: «¿Nos ayudas con una reseña pública?» → Trustpilot, o «Ahora no».
 * Se guarda en el buzón como opinión («[9/10][publicable] comentario», lib/reviews.ts).
 * 4. Con 4 o 5 caritas (8 o 10), DEBAJO de la reseña (que no cambia para nadie): «Regala un
 *    mes, gana un mes» (docs/361). Quien recomendaría la app es a quien conviene pedírselo. No
 *    es filtrar reseñas: la invitación a la reseña es la misma para todos.
 */

import { useState } from "react"
import { useRouter } from "next/navigation"
import { GmInvite } from "@/components/icons/gm-icons"
import { REFERRAL_TOUR_HREF } from "@/components/feedback/referral-invite-dialog"
import { useActiveMembership } from "@/lib/plan-access"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { useAuth } from "@/contexts/auth-context"
import { useLanguage } from "@/contexts/language-context"
import { TRUSTPILOT_REVIEW_URL, GOOGLE_REVIEW_URL } from "@/lib/site-links"
import { ratingBand } from "@/lib/feedback/ask-rules"
import { buildReviewMessage } from "@/lib/reviews"
import type { TranslationKey } from "@/lib/i18n/translations"

/** Caritas de la calificación y su valor en la escala 0–10 de siempre (docs/265). */
const RATING_FACES: { score: number; emoji: string; label: TranslationKey }[] = [
  { score: 0, emoji: "😞", label: "quick_rating_face_1" },
  { score: 3, emoji: "🙁", label: "quick_rating_face_2" },
  { score: 5, emoji: "😐", label: "quick_rating_face_3" },
  { score: 8, emoji: "🙂", label: "quick_rating_face_4" },
  { score: 10, emoji: "😍", label: "quick_rating_face_5" },
]

const ASK_BY_BAND: Record<"low" | "mid" | "high", TranslationKey> = {
  low: "quick_rating_ask_low",
  mid: "quick_rating_ask_mid",
  high: "quick_rating_ask_high",
}

/** Desde qué nota se invita a recomendar (las caritas 🙂 y 😍). */
export const REFERRAL_AFTER_RATING_MIN_SCORE = 8

export function QuickRatingDialog({
  open,
  moment,
  onFinish,
  onReferral,
}: {
  open: boolean
  /** Qué momento disparó la pregunta (queda anotado en el buzón). */
  moment?: string | null
  onFinish: (status: "answered" | "dismissed") => void
  /** Tocó «Invitar a un colega» (docs/361): el orquestador lo anota para no repetir la invitación. */
  onReferral?: () => void
}) {
  const { user, userProfile } = useAuth()
  const { t, language } = useLanguage()
  const router = useRouter()
  const { active: isTeamMember } = useActiveMembership()
  const [score, setScore] = useState<number | null>(null)
  const [comment, setComment] = useState("")
  const [consent, setConsent] = useState(false)
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)

  const band = score === null ? null : ratingBand(score)

  const submit = async () => {
    if (score === null) return
    setSending(true)
    try {
      await fetch("/api/feedback/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "experiencia",
          message: buildReviewMessage({ score, publishable: consent && comment.trim() !== "", comment }),
          userName: userProfile?.fullName || "",
          userEmail: user?.email || "",
          page: `encuesta rápida${moment ? ` · momento: ${moment}` : ""}`,
          language,
        }),
      })
      setSent(true)
    } finally {
      setSending(false)
    }
  }

  const close = () => onFinish(sent ? "answered" : "dismissed")
  const showReferral = sent && score !== null && score >= REFERRAL_AFTER_RATING_MIN_SCORE && !isTeamMember
  const inviteColleague = () => {
    onReferral?.()
    close()
    router.push(REFERRAL_TOUR_HREF)
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="sm:max-w-lg">
        {!sent ? (
          <>
            <DialogHeader>
              <DialogTitle>{t("quick_rating_title")}</DialogTitle>
              <DialogDescription>{t("quick_rating_desc")}</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              {/* 5 caritas de un toque (pedido del dueño, docs/265): la escala 0–10 era molesta.
                  Se guardan en la misma escala (0, 3, 5, 8, 10) para reseñas y /admin. */}
              <div className="grid grid-cols-5 gap-2" role="radiogroup" aria-label={t("quick_rating_title")}>
                {RATING_FACES.map((face) => (
                  <button
                    key={face.score}
                    type="button"
                    role="radio"
                    aria-checked={score === face.score}
                    aria-label={t(face.label)}
                    title={t(face.label)}
                    onClick={() => setScore(face.score)}
                    className={`flex flex-col items-center gap-1 rounded-lg border py-2 transition-colors ${
                      score === face.score ? "bg-primary/10 border-primary" : "hover:bg-accent"
                    }`}
                  >
                    <span className="text-2xl leading-none" aria-hidden>
                      {face.emoji}
                    </span>
                    <span className="text-[11px] leading-tight text-muted-foreground">{t(face.label)}</span>
                  </button>
                ))}
              </div>
              {band && (
                <div className="space-y-2">
                  <Label htmlFor="rating-comment" className="text-sm font-medium text-foreground">
                    {t(ASK_BY_BAND[band])}
                  </Label>
                  <Textarea
                    id="rating-comment"
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder={t("quick_rating_comment_placeholder")}
                    rows={3}
                  />
                  <label className="flex items-start gap-2 text-xs text-muted-foreground">
                    <Checkbox
                      checked={consent}
                      disabled={comment.trim() === ""}
                      onCheckedChange={(v) => setConsent(v === true)}
                      className="mt-0.5"
                    />
                    <span>{t("quick_rating_consent")}</span>
                  </label>
                </div>
              )}
            </div>
            <DialogFooter className="gap-2 sm:gap-0">
              <Button variant="ghost" onClick={close}>
                {t("quick_rating_later")}
              </Button>
              <Button onClick={submit} disabled={score === null || sending}>
                {t("quick_rating_send")}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{t("quick_rating_public_title")}</DialogTitle>
              <DialogDescription>
                {band === "low" ? t("quick_rating_thanks_low") : t("quick_rating_thanks_desc")} {t("quick_rating_public_desc")}
              </DialogDescription>
            </DialogHeader>
            {showReferral && (
              <div data-testid="rating-referral" className="flex items-start gap-3 rounded-lg border border-border bg-primary/5 p-3">
                <GmInvite className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
                <div className="space-y-2">
                  <p className="text-sm text-foreground">{t("referral_after_rating")}</p>
                  <Button size="sm" variant="outline" className="bg-transparent" onClick={inviteColleague}>
                    {t("referral_invite_cta")}
                  </Button>
                </div>
              </div>
            )}
            {/* Tres botones largos (en inglés no cabían en una fila y se cortaba Trustpilot): bajan
                de línea cuando no caben (docs/361). */}
            <DialogFooter className="gap-2 sm:flex-wrap sm:gap-2 sm:space-x-0">
              <Button variant="ghost" onClick={close}>
                {t("quick_rating_later")}
              </Button>
              {GOOGLE_REVIEW_URL && (
                <Button variant="outline" asChild onClick={close}>
                  <a href={GOOGLE_REVIEW_URL} target="_blank" rel="noopener noreferrer">
                    {t("quick_rating_google")}
                  </a>
                </Button>
              )}
              <Button asChild onClick={close}>
                <a href={TRUSTPILOT_REVIEW_URL} target="_blank" rel="noopener noreferrer">
                  {t("quick_rating_trustpilot")}
                </a>
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
