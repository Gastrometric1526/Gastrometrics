"use client"

/**
 * Interruptor «Invitaciones a probar funciones» de Configuración → Notificaciones (docs/367).
 * Apagarlo calla todas las ventanas de invitación; encenderlo las vuelve a abrir y olvida los
 * módulos apagados con «No mostrar más». Se guarda al momento, también en la cuenta.
 */

import { useEffect, useState } from "react"
import { Label } from "@/components/ui/label"
import { InfoHint } from "@/components/info-hint"
import { Switch } from "@/components/ui/switch"
import { useAuth } from "@/contexts/auth-context"
import { useLanguage } from "@/contexts/language-context"
import {changeGuidance,GUIDANCE_CHANGED,readLocalGuidance} from "@/lib/contextual-guidance/client"
import {GUIDE_STATE_KEY,initialGuidance,parseGuidance} from "@/lib/contextual-guidance/engine"
import { loadInviteState, saveInviteState, syncInvitesOff, touchOff } from "@/lib/invite-store"

export function InviteSetting() {
  const { t } = useLanguage()
  const { user } = useAuth()
  const [on, setOn] = useState(true)

  useEffect(() => {
    if(!user)return
    const update=()=>{const old=loadInviteState(user.id,user.user_metadata?.gm_invites_off);const raw=readLocalGuidance(user.id);const remote=initialGuidance(user.user_metadata?.[GUIDE_STATE_KEY],old.allOff);const local=raw?parseGuidance(raw):remote;setOn((local.at>remote.at?local:remote).preference==="auto")}
    update();window.addEventListener(GUIDANCE_CHANGED,update);return()=>window.removeEventListener(GUIDANCE_CHANGED,update)
  }, [user])

  if (!user) return null

  const change = (value: boolean) => {
    setOn(value)
    const current = loadInviteState(user.id, user.user_metadata?.gm_invites_off)
    const next = touchOff(value ? { ...current, allOff: false, off: [], laters: {} } : { ...current, allOff: true })
    saveInviteState(user.id, next)
    void changeGuidance(user.id,{op:"settings",preference:value?"auto":"off"}).then(r=>{if(!r.ok)void syncInvitesOff(next,user.user_metadata?.gm_invites_off)})
  }

  return (
    <div className="flex items-center justify-between gap-4">
      <div className="space-y-0.5">
        <div className="flex items-center gap-1.5"><Label htmlFor="notif-invites">{t("settings_invites")}</Label><InfoHint about={t("settings_invites")}>{t("settings_invites_desc")}</InfoHint></div>
      </div>
      <Switch id="notif-invites" checked={on} onCheckedChange={change} />
    </div>
  )
}
