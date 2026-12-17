"use client"

/**
 * Primera vez en la Ficha Técnica (pedido del dueño, docs/427): mientras la persona no tenga
 * recetas, la Ficha siempre ofrece importar la receta que ya tiene escrita, aunque haya pausado o
 * saltado el tutorial. Se cierra con la X y no vuelve en ese espacio.
 */

import { useEffect, useState } from "react"
import Link from "next/link"
import { FileUp, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/contexts/language-context"

const dismissKey = (businessId: string) => `gm_ficha_import_offer_closed:${businessId}`

export function FichaImportOffer({ businessId }: { businessId: string }) {
  const { t } = useLanguage()
  const [closed, setClosed] = useState(true)
  useEffect(() => {
    try {
      setClosed(localStorage.getItem(dismissKey(businessId)) === "1")
    } catch {
      setClosed(false)
    }
  }, [businessId])
  if (closed) return null
  const close = () => {
    setClosed(true)
    try {
      localStorage.setItem(dismissKey(businessId), "1")
    } catch {}
  }
  const href = `/mis-recetas?import=1${businessId !== "main" ? `&business=${businessId}` : ""}`
  return (
    <div className="relative mb-6 flex flex-col gap-3 rounded-lg border border-primary/30 bg-primary-soft p-4 pr-12 sm:flex-row sm:items-center sm:justify-between" data-testid="ficha-import-offer">
      <div className="flex items-start gap-3">
        <FileUp className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
        <div>
          <p className="font-medium text-foreground">{t("ficha_import_offer_title")}</p>
          <p className="text-sm text-muted-foreground">{t("ficha_import_offer_desc")}</p>
        </div>
      </div>
      <Button asChild className="shrink-0">
        <Link href={href}>{t("journey_ficha_choose_import")}</Link>
      </Button>
      <button
        type="button"
        onClick={close}
        aria-label={t("common_close")}
        className="absolute right-2 top-2 inline-flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}
