/**
 * PostgREST limita las filas por respuesta aun si la consulta no tiene limit.
 * Leer por cursor sobre la PK (no offset) evita saltos al borrar filas previas.
 * La consulta se reconstruye cada vez: los builders de Supabase son mutables.
 * No se corta por una página corta: la configuración del servidor puede poner
 * un límite menor. Se publica la colección completa o se propaga el error;
 * las cachés no reciben una primera página como si fuera toda la colección.
 */
export const ROW_PAGE_SIZE = 1000

interface PageQuery<Row> {
  order(column: "id", options: { ascending: true }): PageQuery<Row>
  gt(column: "id", value: string): PageQuery<Row>
  limit(count: number): PromiseLike<{ data: Row[] | null; error: unknown }>
}

export async function selectAllById<Row extends { id: string }>(
  buildQuery: () => PageQuery<Row>,
): Promise<Row[]> {
  const out: Row[] = []
  const seen = new Set<string>()
  let after: string | null = null
  for (;;) {
    let query = buildQuery().order("id", { ascending: true })
    if (after !== null) query = query.gt("id", after)
    const { data, error } = await query.limit(ROW_PAGE_SIZE)
    if (error) throw error
    if (!data?.length) return out
    for (const row of data) {
      // No asumir que la collation SQL coincide con la de JavaScript. Un id
      // repetido significa que el cursor no avanzó: nunca entregar una lista parcial.
      if (typeof row.id !== "string" || seen.has(row.id)) throw new Error("Cursor de paginación inválido")
      seen.add(row.id)
      out.push(row)
    }
    after = data[data.length - 1].id
  }
}

/** Evita construir URLs PostgREST enormes al consultar ids de una importación. */
export async function selectByIds<Row extends { id: string }>(
  ids: readonly string[],
  buildQuery: (ids: string[]) => PageQuery<Row>,
): Promise<Row[]> {
  const unique = [...new Set(ids)]
  const out: Row[] = []
  for (let from = 0; from < unique.length; from += 50) {
    const chunk = unique.slice(from, from + 50)
    out.push(...(await selectAllById(() => buildQuery(chunk))))
  }
  return out
}
