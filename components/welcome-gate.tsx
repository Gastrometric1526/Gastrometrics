"use client"

/**
 * Antes de ver el Dashboard (pedido del dueño, docs/404): si a la cuenta le toca la bienvenida
 * paso a paso, se la lleva a /bienvenida. Se revisa una vez por sesión del navegador y, mientras
 * tanto, una capa tapa el Dashboard para que no se vea un instante antes de irse. Solo el espacio
 * principal: dentro de un negocio nunca.
 */

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/contexts/auth-context"
import { onboardingCheckedKey } from "@/lib/onboarding"

export function WelcomeGate({ enabled }: { enabled: boolean }) {
  const { user } = useAuth()
  const router = useRouter()
  const [covering, setCovering] = useState(false)

  useEffect(() => {
    if (!enabled || !user) return
    const key = onboardingCheckedKey(user.id)
    try {
      if (sessionStorage.getItem(key)) return
    } catch {}
    let cancelled = false
    setCovering(true)
    fetch("/api/account/onboarding", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : { due: false }))
      .catch(() => ({ due: false }))
      .then((body: { due?: boolean }) => {
        if (cancelled) return
        if (body.due) {
          router.replace("/bienvenida")
          return
        }
        try {
          sessionStorage.setItem(key, "1")
        } catch {}
        setCovering(false)
      })
    return () => {
      cancelled = true
    }
  }, [enabled, user, router])

  if (!covering) return null
  return <div className="fixed inset-0 z-[100] bg-background" aria-hidden="true" />
}
