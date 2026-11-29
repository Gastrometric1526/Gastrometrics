/**
 * Qué avisos le llegan al dueño (pedido del dueño, docs/365). Cada tema se activa o desactiva
 * por separado para los avisos al celular/computadora (push, en todos los aparatos de /admin)
 * y para los correos. Lo que no está en la lista (acceso al panel, exportar todo, el aviso de
 * prueba) llega siempre: es seguridad y no se puede apagar.
 *
 * Las preferencias viven en `prefs.json` del bucket privado `admin-push`. Si no existe o no se
 * puede leer, todo está encendido, como antes.
 */

export const ADMIN_TOPICS = ["signup", "billing", "messages", "surveys", "activity", "businesses", "referrals", "accounts", "system"] as const
export type AdminTopic = (typeof ADMIN_TOPICS)[number]
export type NotifyChannel = "push" | "email"

/** Temas que solo llegan por un canal (el otro no existe para ese tema). */
export const TOPIC_CHANNELS: Record<AdminTopic, NotifyChannel[]> = {
  signup: ["push", "email"],
  billing: ["push", "email"],
  messages: ["push", "email"],
  surveys: ["push"],
  activity: ["push"],
  businesses: ["push", "email"],
  referrals: ["push", "email"],
  accounts: ["push", "email"],
  system: ["push", "email"],
}

export type NotifyPrefs = Record<AdminTopic, Record<NotifyChannel, boolean>>

export function defaultPrefs(): NotifyPrefs {
  return Object.fromEntries(ADMIN_TOPICS.map((topic) => [topic, { push: true, email: true }])) as NotifyPrefs
}

/** Toma lo que venga (archivo o navegador) y devuelve preferencias completas y válidas. Pura. */
export function sanitizePrefs(input: unknown): NotifyPrefs {
  const prefs = defaultPrefs()
  if (!input || typeof input !== "object") return prefs
  const raw = input as Record<string, unknown>
  for (const topic of ADMIN_TOPICS) {
    const entry = raw[topic]
    if (!entry || typeof entry !== "object") continue
    for (const channel of ["push", "email"] as const) {
      const value = (entry as Record<string, unknown>)[channel]
      if (typeof value === "boolean") prefs[topic][channel] = value
    }
  }
  return prefs
}

/** ¿Se manda este aviso? Sin tema (seguridad, prueba) siempre sí. Pura. */
export function isTopicOn(prefs: NotifyPrefs | null, topic: AdminTopic | undefined, channel: NotifyChannel): boolean {
  if (!topic || !prefs) return true
  return prefs[topic]?.[channel] !== false
}
