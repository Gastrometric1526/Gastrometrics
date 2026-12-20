"use client"

/**
 * Quien entró con Google por primera vez completa su perfil (país, moneda y aceptación de los
 * Términos) antes de usar la app (docs/254). También las cuentas de correo del registro corto
 * (docs/452). Al terminar se vuelve a donde iba (por ejemplo, a pagar el plan elegido).
 */

import { useEffect } from "react"
import { usePathname, useRouter } from "next/navigation"
import { useAuth } from "@/contexts/auth-context"
import { needsProfileCompletion } from "@/lib/google-signin"

export function CompleteProfileGate() {
  const { user, userProfile } = useAuth()
  const pathname = usePathname() || "/"
  const router = useRouter()
  const needed = needsProfileCompletion(user, userProfile, pathname)

  useEffect(() => {
    if (needed) router.replace(`/completar-perfil?next=${encodeURIComponent(window.location.pathname + window.location.search)}`)
  }, [needed, router])

  return null
}
