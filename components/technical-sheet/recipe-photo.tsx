"use client"

import { useId, useState } from "react"
import { Upload, X } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import { cn } from "@/lib/utils"

/**
 * Foto de la receta en la Ficha Técnica. En edición se arrastra una imagen o se toca el cuadro para
 * elegirla. Con foto, solo una X en la esquina la quita (pedido del dueño, docs/421; antes había
 * «Cambiar foto» y «Quitar foto»); soltar otra imagen encima la reemplaza.
 */
export function RecipePhoto({
  image,
  name,
  editable,
  onUpload,
  onRemove,
}: {
  image?: string
  name: string
  editable: boolean
  onUpload: (file: File) => void
  onRemove: () => void
}) {
  const { t } = useLanguage()
  const inputId = useId()
  const [dragging, setDragging] = useState(false)

  const fileInput = editable ? (
    <input
      type="file"
      accept="image/*"
      className="hidden"
      id={inputId}
      onChange={(e) => {
        const file = e.target.files?.[0]
        if (file) onUpload(file)
        e.target.value = ""
      }}
    />
  ) : null

  return (
    <div className="flex flex-col items-start gap-2">
      <div
        className={cn(
          "border-2 border-dashed rounded-lg w-48 h-48 flex items-center justify-center bg-muted/50 transition-colors",
          editable && dragging && "border-primary bg-primary/10",
        )}
        onDragOver={
          editable
            ? (e) => {
                e.preventDefault()
                setDragging(true)
              }
            : undefined
        }
        onDragLeave={editable ? () => setDragging(false) : undefined}
        onDrop={
          editable
            ? (e) => {
                e.preventDefault()
                setDragging(false)
                const file = e.dataTransfer.files?.[0]
                if (file && file.type.startsWith("image/")) onUpload(file)
              }
            : undefined
        }
      >
        {image ? (
          <div className="relative h-full w-full">
            <img src={image} alt={name || t("nav_ficha_tecnica")} className="w-full h-full object-cover rounded-lg" />
            {editable && (
              <button
                type="button"
                onClick={onRemove}
                aria-label={t("ficha_tecnica_photo_remove")}
                title={t("ficha_tecnica_photo_remove")}
                data-testid="recipe-photo-remove"
                className="absolute right-1.5 top-1.5 flex h-9 w-9 items-center justify-center rounded-full bg-background/90 text-foreground shadow-md transition-colors hover:bg-destructive hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        ) : editable ? (
          <label htmlFor={inputId} className="flex h-full w-full cursor-pointer flex-col items-center justify-center rounded-lg p-4 text-center hover:bg-primary/5">
            <Upload className="mx-auto h-8 w-8 text-muted-foreground mb-2" aria-hidden="true" />
            <span className="text-sm text-muted-foreground">{t("ficha_tecnica_image_drag_hint")}</span>
            <span className="mt-2 inline-block text-xs text-primary hover:underline">{t("ficha_tecnica_select_file")}</span>
          </label>
        ) : (
          <div className="text-center p-4">
            <Upload className="mx-auto h-8 w-8 text-muted-foreground mb-2" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">{t("ficha_tecnica_no_image")}</p>
          </div>
        )}
      </div>
      {fileInput}
    </div>
  )
}
