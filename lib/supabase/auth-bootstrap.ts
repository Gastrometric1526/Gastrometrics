/** Wait for the explicit hash/remember-me bootstrap. If an auth event arrives during
 * getSession(), that event is newer than the pending read. INITIAL_SESSION is never
 * replayed after bootstrap (it describes the same initial read, not a real change). */
export function createAuthBootstrapGate<T>() {
  let ready = false
  let revision = 0
  let latest: T | undefined
  return {
    observe(event: string, session: T): boolean {
      if (event === "INITIAL_SESSION") return false
      latest = session
      revision++
      return ready
    },
    beginRead: () => revision,
    finishRead(session: T, startedAt: number): T {
      ready = true
      return revision !== startedAt ? latest as T : session
    },
  }
}
