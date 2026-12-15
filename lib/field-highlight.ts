/**
 * Lo que impide guardar se ve (pedido del dueño, docs/421): la pantalla baja hasta el campo que
 * falta, lo enfoca y lo marca con un borde del color de error por unos segundos, además del aviso.
 * La marca es la clase `gm-field-missing` de app/globals.css.
 */
export const MISSING_FIELD_CLASS = "gm-field-missing"
const DURATION_MS = 3500

export function highlightMissingField(selector: string): boolean {
  if (typeof document === "undefined") return false
  const el = document.querySelector<HTMLElement>(selector)
  if (!el) return false
  el.scrollIntoView({ behavior: "smooth", block: "center" })
  try {
    el.focus({ preventScroll: true })
  } catch {
    el.focus()
  }
  el.classList.add(MISSING_FIELD_CLASS)
  el.setAttribute("aria-invalid", "true")
  window.setTimeout(() => {
    el.classList.remove(MISSING_FIELD_CLASS)
    el.removeAttribute("aria-invalid")
  }, DURATION_MS)
  return true
}
