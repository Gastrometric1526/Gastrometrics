/**
 * `pos_data` guarda el POS y, con otros finales de id, el horario del personal (`::staff`,
 * docs/323), las estaciones (`::stations`, docs/424) y el plan de la MEP (`::mep`, docs/431).
 * Los encargos (`::booking::<id>`) y sus clientes (`::customer::<id>`), desde docs/445.
 * Un dato nuevo que se guarde ahí se suma a esta lista.
 */
const NOT_POS = /::(staff|stations|mep)$|::(booking|customer)::/

/**
 * Comienzo del id de las filas de un espacio (docs/445). El id es único en toda la base: con
 * «main::floor» la segunda cuenta que usaba su espacio principal no podía guardar su plano ni
 * cobrar. En el principal lleva la cuenta; en un negocio, el negocio.
 */
export const spaceKey = (businessId: string | null | undefined, userId: string): string =>
  !businessId || businessId === "main" ? `main:${userId}` : businessId

/** La fila `<espacio>::<nombre>`; si no está, la que se guardó antes con «main::». */
export function pickSpaceRow<T extends { id: unknown }>(rows: T[], space: string, name: string): T | undefined {
  return rows.find((r) => r.id === `${space}::${name}`) ?? (space.startsWith("main:") ? rows.find((r) => r.id === `main::${name}`) : undefined)
}

export const isPosRow = (id: string): boolean => !NOT_POS.test(id)

/** La configuración del POS: su fila exacta o, si no está, otra de tipo «config» que sí sea del POS. */
export function pickPosConfigRow<T extends { id: unknown; kind: unknown }>(rows: T[], space: string): T | undefined {
  return pickSpaceRow(rows, space, "config") ?? rows.find((r) => r.kind === "config" && isPosRow(String(r.id)))
}

/** Id del registro de ventas del día: el mismo en todos los aparatos, distinto en cada cuenta. */
export const posDayId = (businessId: string | null | undefined, userId: string, day: string): string => `pos-day-${spaceKey(businessId, userId).replace(":", "-")}-${day}`
