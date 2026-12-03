"use client"

/**
 * Ventana de invitación (docs/367), un solo molde para módulos, funciones, Equipo y Referidos
 * (bocetos aprobados por el dueño): ícono propio en círculo del color del tema, título, para
 * qué sirve, etiqueta opcional, botón principal, «Ahora no» y el enlace «No mostrar más…».
 * Solo presenta; cuándo sale y qué dice lo decide components/invite-coordinator.tsx.
 */

import type { ComponentType } from "react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { useLanguage } from "@/contexts/language-context"

export interface InviteView {
  icon: ComponentType<{ className?: string }>
  title: string
  description: string
  /** Línea pequeña bajo el texto («Todavía no lo has abierto»). */
  note?: string
  /** Etiqueta («Te quedan 4 lugares», «Desde Sous Chef»). */
  chip?: string
  cta: string
  /** Texto del enlace «No mostrar más sobre …». */
  never: string
}

export function InviteDialog({ view, onOpen, onLater, onNever }: { view: InviteView; onOpen: () => void; onLater: () => void; onNever: () => void }) {
  const { t } = useLanguage()
  const Icon = view.icon
  return (
    <Dialog open onOpenChange={(open) => !open && onLater()}>
      <DialogContent className="max-w-md" data-invite-dialog="">
        <DialogHeader>
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft text-primary">
            <Icon className="h-6 w-6" />
          </div>
          <DialogTitle className="text-center">{view.title}</DialogTitle>
          <DialogDescription className="text-center">{view.description}</DialogDescription>
        </DialogHeader>
        {(view.chip || view.note) && (
          <div className="flex flex-col items-center gap-2 text-center">
            {/* Contorno sin relleno: sobre primary-soft el texto no llega a 4.5 en modo claro (docs/310). */}
            {view.chip && <span className="rounded-full border border-primary/40 px-3 py-1 text-xs font-medium text-primary">{view.chip}</span>}
            {view.note && <p className="text-xs text-muted-foreground">{view.note}</p>}
          </div>
        )}
        <DialogFooter className="flex-col gap-2 sm:flex-col sm:space-x-0">
          <Button className="w-full" onClick={onOpen}>
            {view.cta}
          </Button>
          <Button variant="ghost" className="w-full" onClick={onLater}>
            {t("nudge_later")}
          </Button>
          <button
            type="button"
            onClick={onNever}
            className="mx-auto min-h-9 px-2 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
          >
            {view.never}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
