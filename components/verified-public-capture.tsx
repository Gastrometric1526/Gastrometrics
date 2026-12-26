"use client"

import { useLanguage } from "@/contexts/language-context"
import { publicCaptureCopy, type PublicCaptureKind } from "@/lib/i18n/public-capture-copy"
import { mediaLang } from "./landing-showcase"

/** Genuine complete app captures, compressed only (no crop, mockup or retouching).
 * The scanner figures use the 1280px review state; the contextual guide has both
 * real mobile and desktop assets. See manual/public-landing-capture-manifest.json. */
export function VerifiedPublicCapture({ kind }: { kind: PublicCaptureKind }) {
  const { language } = useLanguage()
  const lang = mediaLang(language)
  const copy = publicCaptureCopy(language)
  const name = kind === "guide" ? "guide-waste" : "scan-" + kind
  const desktop = `/landing/${lang}/desk-${name}.webp`
  return (
    <figure data-testid={`public-capture-${kind}`} className="min-w-0 space-y-2">
      <picture className="block rounded-lg overflow-hidden border border-hairline bg-card">
        {kind === "guide" && <source media="(max-width: 639px)" srcSet={`/landing/${lang}/phone-guide-waste.webp`} />}
        {/* Native dimensions preserve the complete review, including the confirmation controls. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={desktop} width={1280} height={900} alt={copy.alt[kind]} loading="lazy" decoding="async" className="block w-full h-auto object-contain max-h-[780px]" />
      </picture>
      <figcaption className="text-xs text-text-3 leading-relaxed">{copy.example}</figcaption>
    </figure>
  )
}
