import { describe, expect, it } from "vitest"
import { readFileSync } from "node:fs"
import { ADMIN_TOPICS, TOPIC_CHANNELS, defaultPrefs, isTopicOn, sanitizePrefs } from "./notify-topics"

describe("qué avisos le llegan al dueño (docs/365)", () => {
  it("de fábrica todo está encendido", () => {
    const prefs = defaultPrefs()
    for (const topic of ADMIN_TOPICS) expect(prefs[topic]).toEqual({ push: true, email: true })
  })

  it("sanitizePrefs toma solo valores sí/no de temas conocidos y completa lo que falta", () => {
    const prefs = sanitizePrefs({ billing: { push: false, email: "no" }, inventado: { push: false }, signup: null })
    expect(prefs.billing).toEqual({ push: false, email: true })
    expect(prefs.signup).toEqual({ push: true, email: true })
    expect(Object.keys(prefs).sort()).toEqual([...ADMIN_TOPICS].sort())
    expect(sanitizePrefs("basura")).toEqual(defaultPrefs())
  })

  it("sin tema (seguridad, prueba) o sin preferencias guardadas, siempre llega", () => {
    const off = sanitizePrefs({ billing: { push: false, email: false } })
    expect(isTopicOn(off, undefined, "push")).toBe(true)
    expect(isTopicOn(null, "billing", "email")).toBe(true)
    expect(isTopicOn(off, "billing", "push")).toBe(false)
    expect(isTopicOn(off, "billing", "email")).toBe(false)
    expect(isTopicOn(off, "signup", "push")).toBe(true)
  })

  it("cada tema tiene al menos un canal y su texto en los 6 idiomas", () => {
    for (const lang of ["es", "en", "da", "fr", "pt", "zh"]) {
      const source = readFileSync(`lib/i18n/locales/${lang}.ts`, "utf8")
      for (const topic of ADMIN_TOPICS) {
        expect(TOPIC_CHANNELS[topic].length).toBeGreaterThan(0)
        expect(source, `${lang}: admin_notify_t_${topic}`).toContain(`admin_notify_t_${topic}:`)
        expect(source, `${lang}: admin_notify_d_${topic}`).toContain(`admin_notify_d_${topic}:`)
      }
    }
  })

  it("los avisos de seguridad no llevan tema (no se pueden apagar)", () => {
    expect(readFileSync("lib/services/admin-access-notify.ts", "utf8")).not.toMatch(/topic:/)
    expect(readFileSync("app/api/admin/export/route.ts", "utf8")).not.toMatch(/topic:/)
  })
})
