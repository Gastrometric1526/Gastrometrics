/**
 * Medición de la bienvenida antes del Dashboard (docs/408, bienvenida de docs/404).
 * Cada evento se guarda una vez por cuenta en `product_events` como `welcome:<tipo>`, con
 * la cuenta en `business_id` (POST /api/account/onboarding). /admin → Números → Bienvenida
 * los resume con `summarizeWelcome`, contando cuentas y no clics.
 */

export const WELCOME_EVENTS = [
  "shown",
  "import:1",
  "manual:1",
  "import:2",
  "manual:2",
  "skipped:hello",
  "skipped:1",
  "skipped:2",
  "done",
  "v2:shown",
  "v2:done",
  "v2:skipped",
  "v2:skipped:hello",
  "v2:skipped:1",
  "v2:skipped:2",
] as const

export type WelcomeEvent = (typeof WELCOME_EVENTS)[number]
export const WELCOME_EVENT_PREFIX = "welcome:"

export function isWelcomeEvent(value: unknown): value is WelcomeEvent {
  return typeof value === "string" && (WELCOME_EVENTS as readonly string[]).includes(value)
}

export function welcomeEventName(event: WelcomeEvent): string {
  return `${WELCOME_EVENT_PREFIX}${event}`
}

export interface WelcomeSummary {
  shown: number
  done: number
  skipped: number
  pending: number
  skippedAt: { hello: number; "1": number; "2": number }
  import1: number
  manual1: number
  import2: number
  manual2: number
  withData: number
  donePercent: number
  skippedPercent: number
  withDataPercent: number
}

const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0)

/**
 * `rows`: filas de `product_events` con `welcome:*`. `accountsWithData`: cuentas que hoy
 * tienen ingredientes o recetas propias (sin los de ejemplo).
 */
export function summarizeWelcome(rows: { event_name: string; business_id: string | null }[], accountsWithData: Set<string>): WelcomeSummary {
  const byAccount = new Map<string, Set<string>>()
  for (const r of rows) {
    if (!r.business_id || !r.event_name.startsWith(WELCOME_EVENT_PREFIX)) continue
    const kind = r.event_name.slice(WELCOME_EVENT_PREFIX.length)
    if (!byAccount.has(r.business_id)) byAccount.set(r.business_id, new Set())
    byAccount.get(r.business_id)!.add(kind)
  }
  const s: WelcomeSummary = {
    shown: 0, done: 0, skipped: 0, pending: 0,
    skippedAt: { hello: 0, "1": 0, "2": 0 },
    import1: 0, manual1: 0, import2: 0, manual2: 0,
    withData: 0, donePercent: 0, skippedPercent: 0, withDataPercent: 0,
  }
  for (const [account, kinds] of byAccount) {
    if (!kinds.has("shown") && !kinds.has("v2:shown")) continue
    s.shown++
    if (kinds.has("done") || kinds.has("v2:done")) s.done++
    else {
      const steps = ["hello", "1", "2"] as const
      const currentSkipAt = steps.filter(step => kinds.has(`v2:skipped:${step}`)).pop()
      const currentSkip = !!currentSkipAt || kinds.has("v2:skipped")
      const at = currentSkip ? currentSkipAt : kinds.has("v2:shown") ? undefined : steps.filter(step => kinds.has(`skipped:${step}`)).pop()
      if (at) {
        s.skipped++
        s.skippedAt[at]++
      } else if (currentSkip) s.skipped++
      else s.pending++
    }
    if (kinds.has("import:1")) s.import1++
    if (kinds.has("manual:1")) s.manual1++
    if (kinds.has("import:2")) s.import2++
    if (kinds.has("manual:2")) s.manual2++
    if (accountsWithData.has(account)) s.withData++
  }
  s.donePercent = pct(s.done, s.shown)
  s.skippedPercent = pct(s.skipped, s.shown)
  s.withDataPercent = pct(s.withData, s.shown)
  return s
}

/** Estado por cuenta: marca persistida de Auth primero; eventos como respaldo. Nunca se
 * deduce que la completó por tener recetas propias ni que la saltó por no tener eventos. */
export type WelcomeAccountStatus = "done" | "skipped" | "pending" | "unrecorded"
export interface WelcomeAccountRow {
  userId: string
  email: string
  confirmed: boolean
  status: WelcomeAccountStatus
}

export function welcomeAccounts(
  users: { id: string; email?: string; confirmed: boolean; state?: "done" | "skipped"; stateVersion?: string }[],
  rows: { event_name: string; business_id: string | null; created_at: string }[],
): WelcomeAccountRow[] {
  const latestTerminal = new Map<string, { status: "done" | "skipped"; at: string }>()
  const seen = new Set<string>()
  const completed = new Set<string>()
  const shownV2 = new Set<string>()
  const terminalV2 = new Map<string, { status: "done" | "skipped"; at: string }>()
  for (const row of rows) {
    if (!row.business_id || !row.event_name.startsWith(WELCOME_EVENT_PREFIX)) continue
    const event = row.event_name.slice(WELCOME_EVENT_PREFIX.length)
    if (!isWelcomeEvent(event)) continue
    seen.add(row.business_id)
    if (event === "v2:shown") shownV2.add(row.business_id)
    const status = event === "done" || event === "v2:done" ? "done" : event.startsWith("skipped:") || event === "v2:skipped" || event.startsWith("v2:skipped:") ? "skipped" : null
    if (!status) continue
    if (status === "done") completed.add(row.business_id)
    if (event.startsWith("v2:")) {
      const previous = terminalV2.get(row.business_id)
      if (!previous || row.created_at > previous.at) terminalV2.set(row.business_id, { status, at: row.created_at })
    }
    const prior = latestTerminal.get(row.business_id)
    if (!prior || row.created_at > prior.at) latestTerminal.set(row.business_id, { status, at: row.created_at })
  }
  return users.map((u) => ({
    userId: u.id, email: u.email || "", confirmed: u.confirmed,
    status: u.state === "done" || completed.has(u.id) ? "done" : u.stateVersion ? (u.state ?? terminalV2.get(u.id)?.status ?? "unrecorded") : terminalV2.get(u.id)?.status ?? (shownV2.has(u.id) && latestTerminal.get(u.id)?.status !== "done" ? "pending" : u.state ?? latestTerminal.get(u.id)?.status ?? (seen.has(u.id) ? "pending" : "unrecorded")),
  }))
}
