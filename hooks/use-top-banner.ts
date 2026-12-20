import { useLayoutEffect, useRef, useState } from "react"

/**
 * Mide una franja fija de arriba y deja su alto en una variable de CSS, para que las pantallas
 * completas (la venta del POS, docs/443) empiecen debajo. Se mide porque en el celular el texto
 * ocupa dos renglones. El mismo alto sirve para el espacio que empuja el resto de la página.
 */
export function useTopBanner(name: "legal" | "preview", visible: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(40)
  useLayoutEffect(() => {
    const el = ref.current
    if (!visible || !el) return
    const root = document.documentElement
    const measure = () => {
      const h = Math.round(el.getBoundingClientRect().height) || 40
      setHeight(h)
      root.style.setProperty(`--gm-top-${name}`, `${h}px`)
    }
    measure()
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure)
    observer?.observe(el)
    return () => {
      observer?.disconnect()
      root.style.removeProperty(`--gm-top-${name}`)
    }
  }, [name, visible])
  return { ref, height }
}
