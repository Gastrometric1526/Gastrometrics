/**
 * `pos_data` guarda el POS y, con otros finales de id, el horario del personal (`::staff`,
 * docs/323), las estaciones (`::stations`, docs/424) y el plan de la MEP (`::mep`, docs/431).
 * Un dato nuevo que se guarde ahí se suma a esta lista.
 */
const NOT_POS = /::(staff|stations|mep)$/

export const isPosRow = (id: string): boolean => !NOT_POS.test(id)

/** La configuración del POS: su fila exacta o, si no está, otra de tipo «config» que sí sea del POS. */
export function pickPosConfigRow<T extends { id: unknown; kind: unknown }>(rows: T[], exactId: string): T | undefined {
  return rows.find((r) => r.id === exactId) ?? rows.find((r) => r.kind === "config" && isPosRow(String(r.id)))
}
