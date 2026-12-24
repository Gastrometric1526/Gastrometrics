/**
 * Un aviso de Stripe se procesa una sola vez (docs/377, punto D). Stripe puede entregar el
 * mismo aviso dos veces casi al mismo tiempo, y algunos pasos (la confirmación de cobro, que
 * lee y escribe `app_metadata`) podían mandar el correo dos veces. El id del aviso se anota
 * en `stripe_events` (migración 0043) antes de procesarlo: la llave primaria hace que solo
 * uno de los dos lo logre. Si el proceso falla, se borra para que el reintento de Stripe corra.
 * Sin la tabla (migración sin correr), todo sigue como antes.
 */

interface EventsDb {
  from: (table: string) => {
    insert: (row: { id: string; type: string }) => PromiseLike<{ error: { code?: string; message?: string } | null }>
    delete: () => { eq: (column: string, value: string) => PromiseLike<{ error: unknown }> }
  }
}

export type ClaimResult = "new" | "duplicate" | "unavailable"

export async function claimStripeEvent(db: EventsDb, event: { id: string; type: string }): Promise<ClaimResult> {
  try {
    const { error } = await db.from("stripe_events").insert({ id: event.id, type: event.type })
    if (!error) return "new"
    if (error.code === "23505") return "duplicate"
    console.error("[stripe/event-dedupe] No se pudo anotar el aviso (se procesa igual):", error)
    return "unavailable"
  } catch (error) {
    console.error("[stripe/event-dedupe] No se pudo anotar el aviso (se procesa igual):", error)
    return "unavailable"
  }
}

/** La tarea diaria borra los avisos de más de 30 días (Stripe reintenta como mucho 3 días). */
export async function pruneStripeEvents(db: { from: (table: string) => { delete: () => { lt: (column: string, value: string) => PromiseLike<{ error: unknown }> } } }, now = Date.now()): Promise<void> {
  try {
    await db.from("stripe_events").delete().lt("received_at", new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString())
  } catch {
    /* sin la migración 0043: nada que limpiar */
  }
}

export async function releaseStripeEvent(db: EventsDb, eventId: string): Promise<void> {
  try {
    const { error } = await db.from("stripe_events").delete().eq("id", eventId)
    if (error) console.error("[stripe/event-dedupe] No se pudo liberar el aviso:", error)
  } catch (error) {
    console.error("[stripe/event-dedupe] No se pudo liberar el aviso:", error)
  }
}
