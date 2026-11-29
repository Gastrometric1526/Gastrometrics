"use client"

/**
 * /admin → Sistema → Descargas y avisos: «Qué avisos te llegan» (pedido del dueño, docs/365).
 * Arriba, activar o quitar los avisos en este aparato (AdminPushToggle). Abajo, cada tema con su
 * interruptor de aviso (celular/computadora) y de correo. Se guarda al tocar. Solo el dueño
 * cambia los temas; el resto del equipo los ve. Entradas al panel y exportaciones llegan siempre.
 */

import { useEffect, useState } from "react"
import { BellRing, ShieldCheck } from "lucide-react"
import { AdminCard } from "@/components/admin/ui"
import { AdminPushToggle } from "@/components/admin/push-toggle"
import { Switch } from "@/components/ui/switch"
import { useLanguage } from "@/contexts/language-context"
import { useToast } from "@/hooks/use-toast"
import { ADMIN_TOPICS, TOPIC_CHANNELS, type AdminTopic, type NotifyChannel, type NotifyPrefs } from "@/lib/admin/notify-topics"

export function NotifyPrefsCard() {
  const { t } = useLanguage()
  const { toast } = useToast()
  const [prefs, setPrefs] = useState<NotifyPrefs | null>(null)
  const [canEdit, setCanEdit] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    fetch("/api/admin/notify-prefs", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return
        setPrefs(data.prefs)
        setCanEdit(Boolean(data.canEdit))
      })
      .catch(() => {})
  }, [])

  const change = async (topic: AdminTopic, channel: NotifyChannel, value: boolean) => {
    if (!prefs) return
    const previous = prefs
    const next = { ...prefs, [topic]: { ...prefs[topic], [channel]: value } }
    setPrefs(next)
    setSaving(true)
    try {
      const res = await fetch("/api/admin/notify-prefs", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prefs: next }) })
      if (!res.ok) throw new Error("save")
      toast({ title: t("admin_notify_saved") })
    } catch {
      setPrefs(previous)
      toast({ title: t("admin_notify_error"), variant: "destructive" })
    } finally {
      setSaving(false)
    }
  }

  return (
    <AdminCard title={t("admin_notify_title")} icon={BellRing} description={t("admin_notify_desc")}>
      <div className="space-y-4" data-testid="notify-prefs-card">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2">
          <p className="min-w-0 text-sm text-muted-foreground">{t("admin_notify_device")}</p>
          <AdminPushToggle />
        </div>

        {prefs && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">{t("admin_notify_col_topic")}</th>
                  <th className="w-16 py-2 px-2 text-center font-medium">{t("admin_notify_col_push")}</th>
                  <th className="w-16 py-2 pl-2 text-center font-medium">{t("admin_notify_col_email")}</th>
                </tr>
              </thead>
              <tbody>
                {ADMIN_TOPICS.map((topic) => (
                  <tr key={topic} className="border-b last:border-0">
                    <td className="py-2 pr-3 align-top">
                      <div className="font-medium">{t(`admin_notify_t_${topic}` as const)}</div>
                      <div className="text-xs text-muted-foreground">{t(`admin_notify_d_${topic}` as const)}</div>
                    </td>
                    {(["push", "email"] as const).map((channel) => (
                      <td key={channel} className="py-2 px-2 text-center align-middle">
                        {TOPIC_CHANNELS[topic].includes(channel) ? (
                          <Switch
                            checked={prefs[topic][channel]}
                            disabled={!canEdit || saving}
                            onCheckedChange={(value) => change(topic, channel, value)}
                            aria-label={`${t(`admin_notify_t_${topic}` as const)} · ${t(channel === "push" ? "admin_notify_col_push" : "admin_notify_col_email")}`}
                            data-testid={`notify-${topic}-${channel}`}
                          />
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{canEdit ? t("admin_notify_always") : `${t("admin_notify_always")} ${t("admin_notify_owner_only")}`}</span>
        </p>
      </div>
    </AdminCard>
  )
}
