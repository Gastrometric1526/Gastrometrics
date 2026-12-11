/**
 * Archivo que pasa de un importador al otro (docs/394): Importar receta encuentra una lista
 * de ingredientes en el libro y lo manda a Ingredientes → Importar, o al revés. Vive en
 * memoria (la navegación de la app no recarga la página); se toma una sola vez.
 */
export type PendingFileTarget = "ingredients" | "recipe"

let pending: { target: PendingFileTarget; file: File } | null = null

export function setPendingFile(target: PendingFileTarget, file: File): void {
  pending = { target, file }
}

export function takePendingFile(target: PendingFileTarget): File | null {
  if (!pending || pending.target !== target) return null
  const file = pending.file
  pending = null
  return file
}
