import { describe, expect, it } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import { Select, SelectTrigger, SelectValue } from "./select"

// docs/412: el valor elegido no se veía en las listas con texto largo: el campo lo cortaba en una
// línea con «…» y, si tenía alto fijo, no podía crecer. Ahora el valor ocupa hasta dos líneas y el
// alto pedido pasa a ser el mínimo.
const triggerOf = (className?: string) => {
  const html = renderToStaticMarkup(
    <Select value="a">
      <SelectTrigger className={className}>
        <SelectValue placeholder="Elige" />
      </SelectTrigger>
    </Select>,
  )
  return { className: (/class="([^"]*)"/.exec(html)?.[1] ?? "").replace(/&amp;/g, "&").replace(/&gt;/g, ">") }
}

describe("SelectTrigger con texto largo", () => {
  it("deja ver el valor en dos líneas en lugar de cortarlo en una", () => {
    const cls = triggerOf().className
    expect(cls).toContain("[&>span]:line-clamp-2")
    expect(cls).not.toContain("[&>span]:line-clamp-1")
    expect(cls).toMatch(/(^|\s)min-h-11(\s|$)/)
    expect(cls).not.toMatch(/(^|\s)h-11(\s|$)/)
  })

  it("un alto fijo pedido por la pantalla pasa a ser el alto mínimo", () => {
    const cls = triggerOf("h-9 w-full sm:w-[230px]").className
    expect(cls).toMatch(/(^|\s)min-h-9(\s|$)/)
    expect(cls).not.toMatch(/(^|\s)h-9(\s|$)/)
    expect(cls).not.toMatch(/(^|\s)min-h-11(\s|$)/)
    expect(cls).toContain("sm:w-[230px]")
  })

  it("también con altos entre corchetes", () => {
    const cls = triggerOf("h-[38px]").className
    expect(cls).toMatch(/(^|\s)min-h-\[38px\](\s|$)/)
    expect(cls).not.toMatch(/(^|\s)h-\[38px\](\s|$)/)
  })
})
