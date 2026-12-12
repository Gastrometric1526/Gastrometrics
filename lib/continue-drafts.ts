/**
 * «Continúa donde lo dejaste» (docs/407): los borradores automáticos que la persona dejó a
 * medias (lib/storage/recipe-draft.ts, lib/storage/form-draft.ts) como enlaces que abren
 * el formulario con el borrador ya puesto. Las páginas abren el formulario con `?continuar=1`
 * (hooks/use-continue-param.ts); la Ficha Técnica recupera su borrador sola.
 */

export type ContinueKind = "recipe" | "ingredient" | "menu" | "purchaseOrder" | "inventory"

export interface FoundDraft {
  savedAt: string
  name?: string | null
}

export interface ContinueItem {
  kind: ContinueKind
  href: string
  savedAt: string
  name: string | null
}

const PATHS: Record<ContinueKind, string> = {
  recipe: "/ficha-tecnica",
  ingredient: "/ingredientes",
  menu: "/menus",
  purchaseOrder: "/ordenes-compra",
  inventory: "/inventario",
}

export function continueItems(found: Partial<Record<ContinueKind, FoundDraft | null>>, businessId: string | null | undefined): ContinueItem[] {
  const items: ContinueItem[] = []
  for (const kind of Object.keys(PATHS) as ContinueKind[]) {
    const draft = found[kind]
    if (!draft?.savedAt) continue
    const params = new URLSearchParams()
    if (kind !== "recipe") params.set("continuar", "1")
    if (businessId) params.set("business", businessId)
    const query = params.toString()
    const name = typeof draft.name === "string" && draft.name.trim() ? draft.name.trim() : null
    items.push({ kind, href: query ? `${PATHS[kind]}?${query}` : PATHS[kind], savedAt: draft.savedAt, name })
  }
  return items.sort((a, b) => new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime())
}
