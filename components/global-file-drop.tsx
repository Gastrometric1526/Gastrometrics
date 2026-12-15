"use client"

/**
 * Arrastrar y soltar en toda la app (pedido del dueño, docs/421). Lo que se suelta va al selector
 * de archivos de la ventana abierta (o, si no hay ventana, de la pantalla), con la regla de
 * `lib/file-drop.ts`. Una pantalla sin selector a la vista puede recibirlo con `usePageFileDrop`
 * (Mis Recetas abre Importar receta con el archivo). Las que ya manejan su propio soltar llaman a
 * `preventDefault()` y este componente no hace nada.
 *
 * También destraba la página (docs/421): si al cerrar una ventana el cuerpo queda con
 * `pointer-events: none` y ya no hay ninguna ventana ni menú abierto, se lo quita.
 */
import { useEffect, useRef, useState } from "react"
import { Upload } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import { useToast } from "@/hooks/use-toast"
import { pickDropInput } from "@/lib/file-drop"

const PAGE_DROP_EVENT = "gm-file-drop"
let pageHandlers = 0

/** Una pantalla recibe el archivo soltado cuando no hay ningún selector a la vista. */
export function usePageFileDrop(handler: (file: File) => void, enabled = true) {
  const ref = useRef(handler)
  ref.current = handler
  useEffect(() => {
    if (!enabled) return
    pageHandlers++
    const listener = (e: Event) => {
      const file = (e as CustomEvent<File>).detail
      if (!file) return
      e.preventDefault()
      ref.current(file)
    }
    window.addEventListener(PAGE_DROP_EVENT, listener)
    return () => {
      pageHandlers--
      window.removeEventListener(PAGE_DROP_EVENT, listener)
    }
  }, [enabled])
}

const OPEN_LAYER = '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]'

function dropScope(): ParentNode {
  const layers = document.querySelectorAll(OPEN_LAYER)
  return layers.length ? layers[layers.length - 1] : document
}

function fileInputs(scope: ParentNode): HTMLInputElement[] {
  return Array.from(scope.querySelectorAll<HTMLInputElement>('input[type="file"]'))
}

const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files")

export function GlobalFileDrop() {
  const { t } = useLanguage()
  const { toast } = useToast()
  const [dragging, setDragging] = useState(false)
  const depth = useRef(0)

  useEffect(() => {
    const canReceive = () => fileInputs(dropScope()).some((i) => !i.disabled) || (dropScope() === document && pageHandlers > 0)

    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return
      depth.current++
      if (canReceive()) setDragging(true)
    }
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return
      depth.current = Math.max(0, depth.current - 1)
      if (depth.current === 0) setDragging(false)
    }
    const onOver = (e: DragEvent) => {
      if (!hasFiles(e) || e.defaultPrevented) return
      // Sin esto el navegador abre el archivo en la pestaña y se pierde la app.
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = canReceive() ? "copy" : "none"
    }
    const onDrop = (e: DragEvent) => {
      depth.current = 0
      setDragging(false)
      if (!hasFiles(e)) return
      if (e.defaultPrevented) return // la pantalla ya lo manejó
      e.preventDefault()
      const files = Array.from(e.dataTransfer?.files ?? [])
      if (!files.length) return
      const scope = dropScope()
      const target = pickDropInput(fileInputs(scope), files[0])
      if (target) {
        const dt = new DataTransfer()
        for (const f of target.multiple ? files : files.slice(0, 1)) dt.items.add(f)
        target.files = dt.files
        target.dispatchEvent(new Event("change", { bubbles: true }))
        return
      }
      if (scope === document && pageHandlers > 0) {
        window.dispatchEvent(new CustomEvent(PAGE_DROP_EVENT, { detail: files[0], cancelable: true }))
        return
      }
      if (fileInputs(scope).length || pageHandlers > 0) {
        toast({ title: t("file_drop_wrong_type_title"), description: t("file_drop_wrong_type_desc"), variant: "destructive" })
      }
    }

    window.addEventListener("dragenter", onEnter)
    window.addEventListener("dragleave", onLeave)
    window.addEventListener("dragover", onOver)
    window.addEventListener("drop", onDrop)
    return () => {
      window.removeEventListener("dragenter", onEnter)
      window.removeEventListener("dragleave", onLeave)
      window.removeEventListener("dragover", onOver)
      window.removeEventListener("drop", onDrop)
    }
  }, [t, toast])

  // Página trabada después de cerrar una ventana (docs/421): dos revisiones seguidas, para no
  // tocar nada mientras una ventana todavía se está cerrando.
  useEffect(() => {
    let stuck = 0
    const id = window.setInterval(() => {
      const body = document.body
      const locked = body.style.pointerEvents === "none"
      const open = document.querySelector(`${OPEN_LAYER}, [data-radix-popper-content-wrapper], [data-state="open"][role="menu"]`)
      stuck = locked && !open ? stuck + 1 : 0
      if (stuck >= 2) {
        body.style.pointerEvents = ""
        stuck = 0
      }
    }, 700)
    return () => window.clearInterval(id)
  }, [])

  if (!dragging) return null
  return (
    <div
      aria-hidden="true"
      data-testid="global-file-drop"
      className="pointer-events-none fixed inset-0 z-[200] flex items-center justify-center bg-background/70 p-6 backdrop-blur-sm"
    >
      <div className="flex max-w-sm flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-primary bg-card px-8 py-10 text-center shadow-lg">
        <Upload className="h-10 w-10 text-primary" />
        <p className="text-base font-semibold text-foreground">{t("file_drop_overlay_title")}</p>
        <p className="text-sm text-muted-foreground">{t("file_drop_overlay_desc")}</p>
      </div>
    </div>
  )
}
