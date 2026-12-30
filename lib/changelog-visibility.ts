import { LATEST_CHANGELOG_VERSION } from "@/lib/changelog-version"

/** La versión que ya estaba disponible al crear realmente la cuenta. Solo información de UX,
 * no concede permisos ni cambia el estado de las notificaciones de cuenta. */
export const CHANGELOG_BASELINE_KEY = "gm_changelog_baseline"

export function currentChangelogBaseline() {
  return { [CHANGELOG_BASELINE_KEY]: LATEST_CHANGELOG_VERSION }
}

/** Para recordatorios que solo esperan a que no haya una novedad pendiente. No marca
 * como leída una novedad nueva ni añade el historial de traducciones a cada pantalla. */
export function baselineIncludesCurrentChangelog(metadata: Record<string, unknown> | null | undefined): boolean {
  return metadata?.[CHANGELOG_BASELINE_KEY] === LATEST_CHANGELOG_VERSION
}

/** Orden explícito del historial (más reciente primero), no la fecha del identificador: el
 * sufijo de una versión no garantiza el momento real del despliegue. Si no hay marca o ya
 * no se conoce, se conserva íntegro el comportamiento anterior. */
export function newerChangelogEntries<T extends { version: string }>(
  entries: T[], metadata: Record<string, unknown> | null | undefined,
): T[] {
  const baseline = metadata?.[CHANGELOG_BASELINE_KEY]
  if (typeof baseline !== "string") return entries
  const index = entries.findIndex((entry) => entry.version === baseline)
  return index < 0 ? entries : entries.slice(0, index)
}
