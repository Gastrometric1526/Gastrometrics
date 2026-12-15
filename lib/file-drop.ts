/**
 * Arrastrar y soltar en cualquier importación (pedido del dueño, docs/421). Un archivo que se
 * suelta en la app se entrega al selector de archivos de la ventana abierta (o de la pantalla),
 * como si se hubiera elegido con el botón: cada importador sigue con su propio manejo.
 * `components/global-file-drop.tsx` lo usa; una pantalla que ya maneja su propio soltar llama a
 * `preventDefault()` y queda fuera.
 */

/** Si el `accept` de un selector deja pasar el archivo (misma regla que el navegador). */
export function acceptsFile(accept: string | null | undefined, file: File): boolean {
  const rules = (accept || "")
    .split(",")
    .map((r) => r.trim().toLowerCase())
    .filter(Boolean)
  if (!rules.length) return true
  const name = file.name.toLowerCase()
  const type = (file.type || "").toLowerCase()
  return rules.some((rule) => {
    if (rule.startsWith(".")) return name.endsWith(rule)
    if (rule.endsWith("/*")) return type.startsWith(rule.slice(0, -1))
    return type === rule
  })
}

/** El selector que recibe el archivo: el marcado `data-file-drop` o el primero que lo acepta. */
export function pickDropInput(inputs: HTMLInputElement[], file: File): HTMLInputElement | null {
  const usable = inputs.filter((i) => !i.disabled && !i.hasAttribute("capture") && acceptsFile(i.getAttribute("accept"), file))
  return usable.find((i) => i.hasAttribute("data-file-drop")) ?? usable[0] ?? null
}
