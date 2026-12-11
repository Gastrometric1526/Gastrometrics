"use client"

/**
 * Aviso de un guardado que la base rechazó (docs/387): sin permiso, negocio bloqueado por el
 * plan, merma sin permiso o sin conexión. La caché ya volvió a lo guardado
 * (`saveFailed`, lib/storage/supabase-cache.ts); aquí solo se le dice a la persona, una vez
 * por ráfaga.
 */

import { useEffect } from "react"
import { toast } from "@/hooks/use-toast"
import { useLanguage } from "@/contexts/language-context"
import { SAVE_FAILED_EVENT } from "@/lib/storage/supabase-cache"

export function SaveFailureNotice() {
  const { t } = useLanguage()
  useEffect(() => {
    let last = 0
    const onFail = () => {
      if (Date.now() - last < 4000) return
      last = Date.now()
      toast({ title: t("save_failed_title"), description: t("save_failed_desc"), variant: "destructive" })
    }
    window.addEventListener(SAVE_FAILED_EVENT, onFail)
    return () => window.removeEventListener(SAVE_FAILED_EVENT, onFail)
  }, [t])
  return null
}
