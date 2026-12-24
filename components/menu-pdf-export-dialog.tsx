"use client"

import { useId, useRef, useState } from "react"
import { FileDown, FileText, Lock, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { DishLabelModePicker, useDishLabelMode } from "@/components/dish-label-mode-picker"
import { useLanguage } from "@/contexts/language-context"
import type { DishLabelMode } from "@/lib/dish-tags"
import type { MenuPDFType } from "@/lib/pdf/menu-pdf-generator"
import { cn } from "@/lib/utils"

interface MenuPdfExportDialogProps {
  menuName: string
  canExport: boolean
  canExportInternal: boolean
  onClose: () => void
  onExport: (type: MenuPDFType, labelMode: DishLabelMode) => Promise<void>
}

/** Una sola pantalla de exportación. La opción de cliente siempre es la inicial,
 *  para no descargar por error la copia que contiene datos administrativos. */
export function MenuPdfExportDialog({
  menuName,
  canExport,
  canExportInternal,
  onClose,
  onExport,
}: MenuPdfExportDialogProps) {
  const { t } = useLanguage()
  const id = useId()
  const [selected, setSelected] = useState<MenuPDFType>("cliente")
  const [labelMode, setLabelMode] = useDishLabelMode()
  const [isExporting, setIsExporting] = useState(false)
  const exporting = useRef(false)
  // Si el permiso cambia mientras está abierto, nunca se conserva una selección
  // que podría mostrar costos. El exportador de la página vuelve a comprobarlo.
  const selectedType = selected === "interno" && !canExportInternal ? "cliente" : selected

  const handleExport = async () => {
    if (exporting.current || !canExport || (selectedType === "interno" && !canExportInternal)) return
    exporting.current = true
    setIsExporting(true)
    try {
      await onExport(selectedType, labelMode)
      // Se queda abierta: el usuario puede descargar ambas copias desde aquí,
      // una a la vez, sin volver al menú.
    } finally {
      exporting.current = false
      setIsExporting(false)
    }
  }

  const options = [
    { type: "cliente" as const, label: t("menus_action_export_client"), description: t("menus_export_client_desc"), icon: Users },
    { type: "interno" as const, label: t("menus_action_export_internal"), description: t("menus_export_internal_desc"), icon: FileText },
  ]

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !exporting.current) onClose() }}>
      <DialogContent data-testid="menu-pdf-export-dialog">
        <DialogHeader>
          <DialogTitle>{t("panel_export_pdf")}</DialogTitle>
          <DialogDescription className="break-words">{menuName}</DialogDescription>
        </DialogHeader>

        {!canExport ? (
          <p role="status" className="text-sm text-muted-foreground">{t("pdf_not_allowed_title")}</p>
        ) : (
          <>
            <RadioGroup
              aria-label={t("panel_export_pdf")}
              value={selectedType}
              disabled={isExporting}
              onValueChange={(type) => {
                if (type === "cliente" || (type === "interno" && canExportInternal)) setSelected(type)
              }}
            >
              {options.map((option) => {
                const Icon = option.icon
                const locked = option.type === "interno" && !canExportInternal
                const inputId = id + "-" + option.type
                return (
                  <div
                    key={option.type}
                    onClick={() => { if (!locked && !exporting.current) setSelected(option.type) }}
                    className={cn(
                      "flex min-w-0 items-start gap-3 rounded-lg border-2 p-3 transition-colors",
                      locked ? "border-border opacity-70" : "cursor-pointer",
                      !locked && selectedType === option.type ? "border-primary bg-primary/5" : "border-border",
                    )}
                  >
                    <RadioGroupItem value={option.type} id={inputId} disabled={locked} className="mt-1 shrink-0" aria-describedby={inputId + "-description"} />
                    <div className="min-w-0 flex-1">
                      <Label htmlFor={inputId} className={cn("flex items-center gap-2 font-semibold leading-snug", !locked && "cursor-pointer")}>
                        <Icon className="h-4 w-4 shrink-0" aria-hidden />
                        <span className="min-w-0 break-words">{option.label}</span>
                      </Label>
                      <p id={inputId + "-description"} className="mt-1 text-sm text-muted-foreground">{option.description}</p>
                      {locked && (
                        <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                          <Lock className="h-3 w-3 shrink-0" aria-hidden /> {t("pdf_not_allowed_title")}
                        </p>
                      )}
                    </div>
                  </div>
                )
              })}
            </RadioGroup>
            {/* Las etiquetas de plato pertenecen a la carta de cliente; la copia
                interna conserva su tabla y gráficas, sin ofrecerle una opción vacía. */}
            {selectedType === "cliente" && (
              <fieldset disabled={isExporting}>
                <DishLabelModePicker value={labelMode} onChange={setLabelMode} />
              </fieldset>
            )}
          </>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isExporting}>
            {t("common_close")}
          </Button>
          {canExport && (
            <Button onClick={() => void handleExport()} disabled={isExporting}>
              <FileDown className="mr-2 h-4 w-4" aria-hidden />
              {isExporting ? t("pdfexport_generating") : t("dish_labels_download")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
