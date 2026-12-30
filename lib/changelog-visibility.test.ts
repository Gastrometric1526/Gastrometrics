import { describe, expect, it } from "vitest"
import { CHANGELOG_BASELINE_KEY, newerChangelogEntries } from "./changelog-visibility"
import { CHANGELOG, getAccountRecentChangelog, getRecentChangelog, latestChangelogApplies } from "./changelog"

const metadata = (v: string) => ({ [CHANGELOG_BASELINE_KEY]: v })
describe("actualizaciones desde la creación de la cuenta", () => {
  it("las cuentas recién registradas no reciben los avisos ya existentes en campana ni modal", () => {
    const baseline = metadata(CHANGELOG[0].version)
    expect(latestChangelogApplies(baseline)).toBe(false)
    expect(getAccountRecentChangelog(baseline)).toEqual([])
  })
  it("una novedad posterior aparece aunque ambas versiones compartan día o sean identificadores no cronológicos", () => {
    const older = [{ version: "2026-12-31h" }, { version: "2026-12-31g" }]
    const future = [{ version: "new" }, ...older]
    expect(newerChangelogEntries(future, metadata(older[0].version))).toEqual([future[0]])
    const now = new Date(`${CHANGELOG[0].version.slice(0,10)}T12:00:00Z`)
    expect(latestChangelogApplies(metadata(CHANGELOG[1].version))).toBe(true)
    expect(getAccountRecentChangelog(metadata(CHANGELOG[1].version), now)).toEqual([CHANGELOG[0]])
  })
  it("no marca como vistas las novedades de cuentas históricas o con marca desconocida", () => {
    const now = new Date(`${CHANGELOG[0].version.slice(0,10)}T12:00:00Z`)
    expect(getAccountRecentChangelog(undefined, now)).toEqual(getRecentChangelog(now))
    expect(getAccountRecentChangelog(metadata("unknown"), now)).toEqual(getRecentChangelog(now))
    expect(getAccountRecentChangelog({ [CHANGELOG_BASELINE_KEY]: { bogus: true } }, now)).toEqual(getRecentChangelog(now))
    expect(latestChangelogApplies(undefined)).toBe(true)
    expect(latestChangelogApplies(metadata("unknown"))).toBe(true)
  })
})
