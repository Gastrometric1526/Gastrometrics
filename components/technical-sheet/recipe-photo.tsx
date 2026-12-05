"use client"

import { useId, useState } from "react"
import { Upload } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/**
 * Foto de la receta en la Ficha Técnica. En edición se arrastra una imagen o se elige un archivo,
 * y con foto se puede cambiar o quitar con botones (docs/372: antes solo se podía arrastrando,
 * así que en el celular una foto no se podía cambiar ni quitar).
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
          <img src={image} alt={name || t("nav_ficha_tecnica")} className="w-full h-full object-cover rounded-lg" />
        ) : (
          <div className="text-center p-4">
            <Upload className="mx-auto h-8 w-8 text-muted-foreground mb-2" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">{editable ? t("ficha_tecnica_image_drag_hint") : t("ficha_tecnica_no_image")}</p>
            {editable && (
              <label htmlFor={inputId} className="mt-2 inline-block cursor-pointer text-xs text-primary hover:underline">
                {t("ficha_tecnica_select_file")}
              </label>
            )}
          </div>
        )}
      </div>
      {fileInput}
      {editable && image && (
        <div className="flex w-48 gap-2">
          <Button asChild variant="outline" size="sm" className="flex-1 cursor-pointer px-2">
            <label htmlFor={inputId}>{t("ficha_tecnica_photo_change")}</label>
          </Button>
          <Button type="button" variant="outline" size="sm" className="flex-1 px-2" onClick={onRemove}>
            {t("ficha_tecnica_photo_remove")}
          </Button>
        </div>
      )}
    </div>
  )
}
