"use client"

/**
 * Un espacio de /admin (rediseño desde cero, docs/292). Arriba el nombre del espacio y para
 * qué sirve; las mismas partes aparecen agrupadas a la izquierda en escritorio y en
 * grupos desplegables en móvil. El contenido seleccionado conserva su nombre y destino.
 */

import type React from "react"
import { useEffect, useState } from "react"
import { ChevronDown, ChevronRight, Lightbulb } from "lucide-react"
import { useLanguage } from "@/contexts/language-context"
import { partInfo, spaceHowTo, spaceParts, type AdminPartRef, type AdminSpace } from "@/lib/admin/nav"
import { cn } from "@/lib/utils"

const HOWTO_KEY = "gm_admin_howto_open"
export const partKey = (p: AdminPartRef) => `${p.tab}:${p.sub}`

export function SpaceView({
  space,
  active,
  content,
  counts,
  banner,
  onOpen,
}: {
  space: AdminSpace
  active: AdminPartRef
  /** Contenido de cada parte, por `tab:sub`. */
  content: Record<string, React.ReactNode>
  /** Número junto a una parte (p. ej. chats esperando), por `tab:sub`. */
  counts?: Record<string, number>
  banner?: React.ReactNode
  onOpen: (part: AdminPartRef) => void
}) {
  const { t } = useLanguage()
  const all = spaceParts(space)
  const info = partInfo(active.tab, active.sub)
  const steps = spaceHowTo(space, t)
  const [howOpen, setHowOpen] = useState(false)
  const activeGroup = space.groups.findIndex((g) => g.parts.some((p) => partKey(p) === partKey(active)))
  const [mobileGroup, setMobileGroup] = useState(activeGroup)
  useEffect(() => setMobileGroup(activeGroup), [space.id, activeGroup])
  useEffect(() => {
    try {
      setHowOpen((JSON.parse(localStorage.getItem(HOWTO_KEY) || "{}") as Record<string, boolean>)[space.id] ?? false)
    } catch {
      setHowOpen(false)
    }
  }, [space.id])
  const toggleHow = () => {
    const next = !howOpen
    setHowOpen(next)
    try {
      const saved = JSON.parse(localStorage.getItem(HOWTO_KEY) || "{}") as Record<string, boolean>
      localStorage.setItem(HOWTO_KEY, JSON.stringify({ ...saved, [space.id]: next }))
    } catch {}
  }

  return (
    <div className="space-y-5" data-admin-space-view={space.id}>
      <div className="space-y-2">
        <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">{t(space.label)}</h2>
        <p className="max-w-3xl text-muted-foreground">{t(space.desc)}</p>
        {steps.length > 0 && (
          <button type="button" onClick={toggleHow} aria-expanded={howOpen} className="inline-flex items-center gap-1.5 text-sm font-medium text-primary">
            <Lightbulb className="h-4 w-4" />
            {t("admin_howto_title")}
            <ChevronDown className={cn("h-4 w-4 transition-transform", howOpen && "rotate-180")} />
          </button>
        )}
        {howOpen && steps.length > 0 && (
          <ol className="max-w-3xl space-y-2 rounded-2xl bg-muted/60 p-4 text-sm text-muted-foreground">
            {steps.map((s, i) => (
              <li key={i} className="flex gap-3">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-background text-[11px] font-semibold text-primary">{i + 1}</span>
                <span>{s}</span>
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className={cn("min-w-0", all.length > 1 && "grid gap-5 lg:grid-cols-[minmax(12rem,15rem)_minmax(0,1fr)] xl:gap-8")}>
      {all.length > 1 && (
        <nav aria-label={t(space.label)} className="min-w-0 self-start rounded-xl border border-border bg-card p-2 lg:sticky lg:top-36 lg:max-h-[calc(100dvh-10rem)] lg:overflow-y-auto" data-admin-parts>
          {space.groups.map((group, gi) => (
            <div key={gi} className="border-b border-border/70 last:border-b-0">
              {group.label && (
                <>
                  <button type="button" className="flex min-h-11 w-full items-center justify-between gap-2 px-2 text-left text-xs font-semibold text-foreground lg:hidden" aria-expanded={gi === mobileGroup} aria-controls={`admin-group-${space.id}-${gi}`} onClick={() => setMobileGroup(gi === mobileGroup ? -1 : gi)} data-admin-group={gi}>
                    <span className="min-w-0 flex-1">{t(group.label)}</span>
                    {group.parts.reduce((n, p) => n + (counts?.[partKey(p)] ?? 0), 0) > 0 && <span className="rounded-full bg-primary px-1.5 text-[11px] text-primary-foreground">{group.parts.reduce((n, p) => n + (counts?.[partKey(p)] ?? 0), 0)}</span>}
                    <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", gi === mobileGroup && "rotate-180")} />
                  </button>
                  <h3 className="hidden px-2 pb-1 pt-3 text-xs font-semibold text-muted-foreground lg:block">{t(group.label)}</h3>
                </>
              )}
              <div id={`admin-group-${space.id}-${gi}`} className={cn("grid grid-cols-2 gap-1 pb-1 lg:grid-cols-1", group.label && gi !== mobileGroup && "hidden lg:grid")}>
                {group.parts.map((p) => {
                  const pi = partInfo(p.tab, p.sub)
                  if (!pi || content[partKey(p)] === undefined) return null
                  const isActive = partKey(p) === partKey(active)
                  const n = counts?.[partKey(p)]
                  return (
                    <button
                      key={partKey(p)}
                      type="button"
                      data-admin-part={p.sub}
                      data-admin-part-tab={p.tab}
                      aria-current={isActive ? "page" : undefined}
                      onClick={() => onOpen(p)}
                      className={cn(
                        "flex min-h-11 min-w-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary",
                        isActive ? "bg-primary/10 font-semibold text-primary" : "text-foreground hover:bg-muted",
                      )}
                    >
                      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{t(pi.label)}</span>
                      {n ? (
                        <span className={cn("rounded-full px-1.5 text-[11px] font-semibold tabular-nums", "bg-primary text-primary-foreground")}>{n}</span>
                      ) : null}
                      {isActive && <ChevronRight className="hidden h-3.5 w-3.5 shrink-0 lg:block" />}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </nav>
      )}

      <div className="min-w-0 space-y-4">
      {banner}

      <section data-admin-block={active.sub} className="min-w-0 space-y-4">
        {all.length > 1 && info && (
          <div className="space-y-1 border-b border-border pb-3">
            <h3 className="text-lg font-semibold text-foreground">{t(info.label)}</h3>
            <p className="text-sm text-muted-foreground">{t(info.desc)}</p>
          </div>
        )}
        <div className="space-y-6">{content[partKey(active)]}</div>
      </section>
      </div>
      </div>
    </div>
  )
}
