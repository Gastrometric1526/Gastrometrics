"use client"

/**
 * Instalar /admin como su propia app (pedido del dueño, docs/365).
 * - AdminInstallCapture (en app/admin/layout.tsx) guarda el aviso `beforeinstallprompt` de Chrome
 *   apenas llega: sale una sola vez al cargar, antes de que la persona abra Sistema.
 * - AdminInstallCard ofrece el botón «Instalar app de admin»; si el navegador no lo permite
 *   (iPhone, Firefox), explica cómo hacerlo a mano. Ya instalada, lo dice.
 */

import { useEffect, useState } from "react"
import { Download, Smartphone } from "lucide-react"
import { AdminCard } from "@/components/admin/ui"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/contexts/language-context"

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }
type AdminWindow = Window & { __gmAdminInstall?: InstallPrompt | null }

const EVENT = "gm-admin-install-ready"

export function AdminInstallCapture() {
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault()
      ;(window as AdminWindow).__gmAdminInstall = e as InstallPrompt
      window.dispatchEvent(new Event(EVENT))
    }
    const onInstalled = () => {
      ;(window as AdminWindow).__gmAdminInstall = null
      window.dispatchEvent(new Event(EVENT))
    }
    window.addEventListener("beforeinstallprompt", onPrompt)
    window.addEventListener("appinstalled", onInstalled)
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt)
      window.removeEventListener("appinstalled", onInstalled)
    }
  }, [])
  return null
}

function isStandalone(): boolean {
  if (typeof window === "undefined") return false
  return window.matchMedia?.("(display-mode: standalone)").matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
}

function isIos(): boolean {
  return typeof navigator !== "undefined" && /iPad|iPhone|iPod/.test(navigator.userAgent)
}

export function AdminInstallCard() {
  const { t } = useLanguage()
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null)
  const [installed, setInstalled] = useState(false)
  const [ios, setIos] = useState(false)

  useEffect(() => {
    const sync = () => {
      setPrompt((window as AdminWindow).__gmAdminInstall ?? null)
      setInstalled(isStandalone())
    }
    setIos(isIos())
    sync()
    window.addEventListener(EVENT, sync)
    return () => window.removeEventListener(EVENT, sync)
  }, [])

  const install = async () => {
    if (!prompt) return
    await prompt.prompt()
    const { outcome } = await prompt.userChoice
    ;(window as AdminWindow).__gmAdminInstall = null
    setPrompt(null)
    if (outcome === "accepted") setInstalled(true)
  }

  return (
    <AdminCard title={t("admin_install_title")} icon={Smartphone} description={t("admin_install_desc")}>
      <div className="space-y-2" data-testid="admin-install-card">
        {installed ? (
          <p className="text-sm text-success">{t("admin_install_done")}</p>
        ) : (
          <>
            {prompt && (
              <Button onClick={install} className="h-9 gap-2" data-testid="admin-install-button">
                <Download className="h-4 w-4" />
                {t("admin_install_button")}
              </Button>
            )}
            <p className="text-sm text-muted-foreground">{ios ? t("admin_install_ios") : prompt ? null : t("admin_install_manual")}</p>
          </>
        )}
      </div>
    </AdminCard>
  )
}
