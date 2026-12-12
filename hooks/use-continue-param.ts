"use client"

/**
 * `?continuar=1` (tarjeta «Continúa donde lo dejaste» del Dashboard, docs/407): abre el
 * formulario de un registro nuevo, donde useFormDraft recupera el borrador, y quita el
 * parámetro de la dirección para que recargar no lo vuelva a abrir.
 */

import { useEffect, useRef } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"

export function useContinueParam(open: () => void, ready = true) {
  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const openRef = useRef(open)
  openRef.current = open
  useEffect(() => {
    if (!ready || searchParams.get("continuar") !== "1") return
    openRef.current()
    const params = new URLSearchParams(searchParams.toString())
    params.delete("continuar")
    router.replace(params.size ? `${pathname}?${params}` : pathname)
  }, [ready, searchParams, router, pathname])
}
