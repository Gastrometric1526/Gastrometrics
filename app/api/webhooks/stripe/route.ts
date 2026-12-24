/**
 * Webhook de Stripe — recibe eventos de pago (checkout completado, suscripción
 * actualizada/cancelada) y actualiza account_plans de verdad (ver
 * supabase/migrations/0004_account_plans.sql). Registrado en Stripe Developers >
 * Webhooks apuntando a https://<dominio>/api/webhooks/stripe, escuchando
 * "checkout.session.completed", "customer.subscription.updated" y
 * "customer.subscription.deleted" — "Signing secret" en STRIPE_WEBHOOK_SECRET.
 *
 * La verificación de firma (stripe.webhooks.constructEvent) es la razón por la que
 * este endpoint necesita el body crudo, no JSON parseado — por eso usa
 * request.text() en vez de request.json().
 *
 * Por qué esta ruta usa la service role key (lib/supabase/admin.ts) y no la sesión
 * del usuario: Stripe llama a este endpoint servidor-a-servidor, sin cookies ni
 * sesión de nadie — no hay "usuario actual" que autenticar. La cuenta a la que
 * aplicar el cambio se identifica por datos que sí vienen firmados por Stripe
 * (session.client_reference_id / subscription.metadata.accountId, puestos por este
 * mismo backend al crear el checkout, ver app/api/checkout/route.ts) o, para eventos
 * que no traen esa metadata (ej. baja de suscripción iniciada desde el Portal de
 * Cliente), por el stripe_customer_id ya guardado en account_plans.
 */

import { LIVE_SUBSCRIPTION_STATUSES, checkoutPaid, subscriptionEventApplies } from "@/lib/stripe/subscription-rules"
import { NextResponse } from "next/server"
import { getStripeClient } from "@/lib/stripe/client"
import { getSupabaseAdminClient } from "@/lib/supabase/admin"
import { getPlanBySlug } from "@/lib/plans"
import { sendPlanChangedEmail, sendSubscriptionCancelledEmail, sendOwnerBillingNotification } from "@/lib/services/notify-billing"
import { confirmPayment } from "@/lib/services/payment-notice"
import { markFounderPriceLost } from "@/lib/services/founder-grant"
import { isNewPaymentFailure, paidRecordFromInvoice, type InvoiceLike } from "@/lib/payment-notice"
import { logPlanHistory, recordPlanChangeNotice } from "@/lib/services/plan-change-notice"
import { claimStripeEvent, releaseStripeEvent } from "@/lib/stripe/event-dedupe"
import {
  getScheduledRenewal,
  saveScheduledRenewal,
  cancelScheduledRenewal,
  verifyScheduledRenewal,
} from "@/lib/services/scheduled-renewal"

const FREE_PLAN_SLUG = "foodie"

async function getCurrentPlanSlug(accountId: string): Promise<string> {
  const admin = getSupabaseAdminClient()
  const { data, error } = await admin.from("account_plans").select("plan_slug").eq("account_id", accountId).maybeSingle()
  if (error) throw new Error("No se pudo leer el plan de la cuenta", { cause: error })
  return data?.plan_slug || FREE_PLAN_SLUG
}

async function setPlanForAccount(accountId: string, planSlug: string, extra: Record<string, unknown> = {}) {
  const admin = getSupabaseAdminClient()
  // Un plan real, pagado por Stripe, nunca vence por sí solo (el propio webhook lo
  // maneja vía customer.subscription.deleted) — se limpia por si esta cuenta tuvo
  // antes un plan_expires_at de un vencimiento asignado a mano desde /admin (docs/59).
  let { error } = await admin.from("account_plans").upsert({
    account_id: accountId,
    plan_slug: planSlug,
    plan_expires_at: null,
    updated_at: new Date().toISOString(),
    ...extra,
  })

  // Tolera que supabase/migrations/0008_plan_expiry.sql y/o
  // 0023_plan_cancellation_status.sql todavía no se hayan corrido (columnas nuevas)
  // — sin esto, aplicar un plan real pagado se rompería por completo (pagos ya
  // cobrados sin que el plan real se active) hasta que alguien las corra. Se
  // reintenta primero sin cancel_at_period_end/current_period_end (solo
  // informativos, no bloquean el plan real) antes de darse por vencido.
  if (error) {
    const { cancel_at_period_end, current_period_end, ...extraWithoutCancelInfo } = extra as Record<string, unknown>
    const fallback = await admin.from("account_plans").upsert({
      account_id: accountId,
      plan_slug: planSlug,
      updated_at: new Date().toISOString(),
      ...extraWithoutCancelInfo,
    })
    error = fallback.error
  }

  if (error) {
    console.error("[api/webhooks/stripe] Error guardando el plan:", error)
    // docs/375: sin esto la ruta respondía 200 y Stripe daba el aviso por entregado, con el
    // pago cobrado y el plan sin aplicar. Con el error, responde 500 y Stripe reintenta.
    throw new Error("No se pudo guardar el plan de la cuenta")
  }
}

async function getAccountSubscriptionId(accountId: string): Promise<string | null> {
  const { data, error } = await getSupabaseAdminClient().from("account_plans").select("stripe_subscription_id").eq("account_id", accountId).maybeSingle()
  if (error) throw new Error("No se pudo leer la suscripción de la cuenta", { cause: error })
  return data?.stripe_subscription_id ?? null
}

async function findAccountIdByStripeCustomer(customerId: string): Promise<string | null> {
  const admin = getSupabaseAdminClient()
  const { data, error } = await admin
    .from("account_plans")
    .select("account_id")
    .eq("stripe_customer_id", customerId)
    .maybeSingle()
  if (error) {
    // Sin fila es un cliente desconocido; un error de base no lo es. Stripe debe reintentar.
    throw new Error("No se pudo buscar la cuenta de Stripe", { cause: error })
  }
  return data?.account_id ?? null
}

export async function POST(request: Request) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET
  if (!webhookSecret) {
    return NextResponse.json({ error: "STRIPE_WEBHOOK_SECRET no está configurado." }, { status: 503 })
  }

  const signature = request.headers.get("stripe-signature")
  if (!signature) {
    return NextResponse.json({ error: "Falta el header stripe-signature." }, { status: 400 })
  }

  const rawBody = await request.text()
  const stripe = getStripeClient()

  let event
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret)
  } catch (error) {
    console.error("[api/webhooks/stripe] Firma inválida:", error)
    return NextResponse.json({ error: "Firma inválida." }, { status: 400 })
  }

  // docs/377 (punto D): un aviso repetido (Stripe a veces entrega el mismo dos veces) no se
  // vuelve a procesar. Sin la migración 0043, todo sigue como antes.
  const eventsDb = getSupabaseAdminClient() as unknown as Parameters<typeof claimStripeEvent>[0]
  if ((await claimStripeEvent(eventsDb, event)) === "duplicate") {
    return NextResponse.json({ received: true, duplicate: true })
  }

  // Todo error al procesar el aviso responde 500 para que Stripe lo vuelva a mandar (hasta
  // 3 días). Los pasos ya hechos son idempotentes: aplicar el mismo plan otra vez no cambia
  // nada ni manda correos repetidos (docs/375).
  try {
  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as {
        client_reference_id?: string | null
        metadata?: { planSlug?: string; accountId?: string; scheduledRenewal?: string; startsAt?: string }
        customer?: string | { id: string }
        subscription?: string | { id: string }
        payment_status?: string
      }
      const accountId = session.metadata?.accountId || session.client_reference_id
      const planSlug = session.metadata?.planSlug
      const customerId = typeof session.customer === "string" ? session.customer : session.customer?.id
      const subscriptionId =
        typeof session.subscription === "string" ? session.subscription : session.subscription?.id

      // Pago programado al vencer el plan (docs/165): no se cobró nada todavía, el plan
      // no cambia; se aplica cuando Stripe confirme el primer cobro.
      if (session.metadata?.scheduledRenewal === "1") {
        if (accountId && planSlug && subscriptionId) {
          await saveScheduledRenewal({
            accountId,
            planSlug,
            subscriptionId,
            customerId: customerId ?? null,
            startsAt: session.metadata.startsAt || new Date().toISOString(),
          })
        }
        break
      }
      // docs/165: solo con el pago confirmado por Stripe.
      // Saldo a favor que cubre todo el primer cobro: Stripe dice «no_payment_required» (docs/455).
      const current = subscriptionId ? await stripe.subscriptions.retrieve(subscriptionId) : null
      if (!checkoutPaid(session.payment_status, current ? current.status : session.payment_status === "paid" ? "active" : null)) {
        console.error("[api/webhooks/stripe] checkout.session.completed sin pago confirmado:", session.payment_status)
        break
      }
      // Un aviso que llega tarde no revive una suscripción que ya terminó (docs/242).
      if (current && !LIVE_SUBSCRIPTION_STATUSES.includes(current.status)) break
      if (accountId) await cancelScheduledRenewal(accountId)

      if (accountId && planSlug && getPlanBySlug(planSlug).slug === planSlug) {
        await setPlanForAccount(accountId, planSlug, {
          stripe_customer_id: customerId ?? null,
          stripe_subscription_id: subscriptionId ?? null,
          // Suscripción recién creada — nunca "cancelando" (limpia cualquier estado
          // viejo de una suscripción anterior de esta cuenta que sí lo hubiera sido).
          cancel_at_period_end: false,
          current_period_end: null,
        })

        // Correo de confirmación del primer pago (ver docs/77) — no existía ninguno:
        // el webhook solo aplicaba el plan, nadie recibía nada con la marca de
        // GastroMetrics más allá del recibo genérico de Stripe (si esa opción está
        // prendida en el dashboard de Stripe). Reusa la misma plantilla de "cambio de
        // plan" (06-cambio-plan.html) — desde docs/76, este evento SOLO se dispara
        // para una suscripción nueva de verdad (cambiar entre planes pagos ya no pasa
        // por Checkout, actualiza la existente en el lugar), así que "vino de Foodie"
        // es una base real, no una suposición. Best-effort: un correo perdido no debe
        // hacer que Stripe reintente el evento completo, el plan ya quedó aplicado.
        if (subscriptionId) {
          try {
            const subscription = await getStripeClient().subscriptions.retrieve(subscriptionId)
            const subscriptionItem = subscription.items.data[0]
            const amountCents =
              typeof subscriptionItem?.price.unit_amount === "number" ? subscriptionItem.price.unit_amount : null
            await sendPlanChangedEmail({
              accountId,
              fromPlanSlug: FREE_PLAN_SLUG,
              toPlanSlug: planSlug,
              nextChargeUnixSeconds: subscriptionItem?.current_period_end ?? null,
              nextChargeAmountCents: amountCents,
              source: "stripe",
            })
            // Popup de "tu plan cambió" en el próximo ingreso al dashboard (docs/89).
            await recordPlanChangeNotice({
              accountId,
              fromPlanSlug: FREE_PLAN_SLUG,
              toPlanSlug: planSlug,
              amountCents,
              nextChargeUnixSeconds: subscriptionItem?.current_period_end ?? null,
              expiresAtUnixSeconds: null,
              source: "stripe",
            })
            // Aviso al dueño del proyecto — pedido explícito, ver notify-billing.ts.
            await sendOwnerBillingNotification({
              event: "new_subscription",
              accountId,
              fromPlanSlug: FREE_PLAN_SLUG,
              toPlanSlug: planSlug,
              amountCents,
            })
          } catch (emailError) {
            console.error("[api/webhooks/stripe] Error mandando el correo de confirmación de pago:", emailError)
          }
        }
      } else {
        console.error("[api/webhooks/stripe] checkout.session.completed sin accountId/planSlug válidos")
      }
      break
    }
    // Cubre upgrades/downgrades hechos desde el Portal de Cliente de Stripe
    // (app/api/stripe/portal/route.ts) — esos cambios no pasan por /api/checkout, así
    // que este es el único punto donde la app se entera de que el plan cambió.
    case "customer.subscription.updated": {
      // BUG CORREGIDO (ver docs/77): current_period_end vivía en la raíz de la
      // suscripción en versiones viejas de la API de Stripe — esta cuenta ya usa una
      // versión donde ese campo se movió a cada ítem de la suscripción
      // (subscription.items.data[].current_period_end). El tipo suelto de acá abajo
      // seguía declarando el campo viejo, así que TypeScript nunca marcó el error —
      // en la práctica, "próximo cobro" en el correo de cambio de plan venía saliendo
      // "—" siempre, nunca la fecha real.
      const subscription = event.data.object as {
        id: string
        customer: string | { id: string }
        metadata?: { planSlug?: string; accountId?: string }
        status: string
        cancel_at_period_end?: boolean
        items?: { data?: Array<{ current_period_end?: number; price?: { unit_amount?: number | null } }> }
      }
      const customerId = typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id
      let planSlug = subscription.metadata?.planSlug
      const accountId = subscription.metadata?.accountId || (await findAccountIdByStripeCustomer(customerId))

      // Cobro fallido (docs/183): Stripe pasa la suscripción a past_due/unpaid cuando un
      // cobro falla. Se le confirma a la persona («no se te cobró nada») y al dueño.
      const previousStatus = (event.data as { previous_attributes?: { status?: string } }).previous_attributes?.status
      if (accountId && isNewPaymentFailure(subscription.status, previousStatus)) {
        try {
          const periodEnd = subscription.items?.data?.[0]?.current_period_end ?? 0
          await confirmPayment(accountId, {
            status: "failed",
            amountCents: subscription.items?.data?.[0]?.price?.unit_amount ?? null,
            currency: "usd",
            planSlug: planSlug || null,
            at: new Date().toISOString(),
            invoiceUrl: null,
            nextAt: null,
            key: `sub:${subscription.id}:failed:${periodEnd}`,
          })
        } catch (paymentError) {
          console.error("[api/webhooks/stripe] Error confirmando el cobro fallido:", paymentError)
        }
      }

      // Suscripción de un pago programado que todavía no se cobró (docs/165): no se toca
      // el plan con su estado (en prueba o activo sin pagar); se revisa la factura en Stripe.
      if (accountId && (await getScheduledRenewal(accountId))?.subscriptionId === subscription.id) {
        await verifyScheduledRenewal(accountId)
        break
      }

      if (accountId && planSlug && getPlanBySlug(planSlug).slug === planSlug) {
        // Stripe no garantiza el orden de los avisos (docs/242): se usa el estado de ahora,
        // no el del evento. Si falla la consulta, el 500 hace que Stripe lo reintente.
        const live = await stripe.subscriptions.retrieve(subscription.id)
        subscription.status = live.status
        subscription.cancel_at_period_end = live.cancel_at_period_end
        subscription.items = live.items as typeof subscription.items
        // El plan también se lee de ahora (docs/386): un aviso atrasado de antes de un
        // cambio de plan traía el plan anterior en su metadata y devolvía la cuenta a ese plan.
        const livePlanSlug = (live.metadata as { planSlug?: string } | undefined)?.planSlug
        if (livePlanSlug && getPlanBySlug(livePlanSlug).slug === livePlanSlug) planSlug = livePlanSlug
        if (
          !subscriptionEventApplies({
            subscriptionId: subscription.id,
            accountSubscriptionId: await getAccountSubscriptionId(accountId),
            status: live.status,
          })
        ) {
          break
        }
        const resolvedPlanSlug = LIVE_SUBSCRIPTION_STATUSES.includes(subscription.status) ? planSlug : FREE_PLAN_SLUG
        const previousPlanSlug = await getCurrentPlanSlug(accountId)
        // Cancelación programada antes de este evento, para el historial (docs/301).
        const { data: cancelBefore, error: cancelReadError } = await getSupabaseAdminClient().from("account_plans").select("cancel_at_period_end").eq("account_id", accountId).maybeSingle()
        // Tolera solo una columna aún no migrada, no un fallo transitorio de la base.
        if (cancelReadError && !["42703", "PGRST204"].includes(cancelReadError.code)) {
          throw new Error("No se pudo leer la cancelación de la cuenta", { cause: cancelReadError })
        }
        const nextChargeUnixSeconds = subscription.items?.data?.[0]?.current_period_end ?? null
        const amountCents = subscription.items?.data?.[0]?.price?.unit_amount ?? null
        // "Cancelando, termina el [fecha]" — pedido explícito del dueño del proyecto:
        // el Portal de Cliente de Stripe por default no borra la suscripción al
        // cancelarla, la deja activa (cancel_at_period_end=true) hasta el final del
        // período ya pagado, y recién ahí dispara customer.subscription.deleted. Sin
        // esto la app se veía exactamente igual que una suscripción normal durante
        // todo ese tiempo, sin confirmarle al usuario que su cancelación sí se
        // registró. Solo tiene sentido mientras el plan pagado sigue activo — si ya
        // se resolvió a gratis (status inactivo) no hay nada "en curso" que avisar.
        const isCancelling = resolvedPlanSlug === planSlug && Boolean(subscription.cancel_at_period_end)
        await setPlanForAccount(accountId, resolvedPlanSlug, {
          stripe_customer_id: customerId,
          stripe_subscription_id: subscription.id,
          cancel_at_period_end: isCancelling,
          current_period_end: nextChargeUnixSeconds ? new Date(nextChargeUnixSeconds * 1000).toISOString() : null,
        })
        // Canceló o quitó la cancelación (mismo plan): no cambia el plan, pero va al historial.
        if (previousPlanSlug === resolvedPlanSlug && Boolean(cancelBefore?.cancel_at_period_end) !== isCancelling) {
          await logPlanHistory({
            accountId,
            from: resolvedPlanSlug,
            to: resolvedPlanSlug,
            origin: "stripe",
            kind: isCancelling ? "cancel_scheduled" : "cancel_undone",
            until: isCancelling && nextChargeUnixSeconds ? new Date(nextChargeUnixSeconds * 1000).toISOString() : null,
          })
        }
        // Correo best-effort — el plan ya quedó aplicado arriba sin importar si esto
        // falla, así que un error de Resend no debe hacer que Stripe reintente el
        // evento completo.
        try {
          await sendPlanChangedEmail({
            accountId,
            fromPlanSlug: previousPlanSlug,
            toPlanSlug: resolvedPlanSlug,
            nextChargeUnixSeconds,
            nextChargeAmountCents: amountCents,
            source: "stripe",
          })
          // Popup de "tu plan cambió" en el próximo ingreso al dashboard (docs/89).
          await recordPlanChangeNotice({
            accountId,
            fromPlanSlug: previousPlanSlug,
            toPlanSlug: resolvedPlanSlug,
            amountCents,
            nextChargeUnixSeconds,
            expiresAtUnixSeconds: null,
            source: "stripe",
          })
          // Aviso al dueño del proyecto — solo si de verdad cambió el plan (este evento
          // también se dispara en cada renovación sin cambio real, ver docs/89).
          if (previousPlanSlug !== resolvedPlanSlug) {
            await sendOwnerBillingNotification({
              event: "plan_changed",
              accountId,
              fromPlanSlug: previousPlanSlug,
              toPlanSlug: resolvedPlanSlug,
              amountCents,
            })
          }
        } catch (emailError) {
          console.error("[api/webhooks/stripe] Error mandando el correo de cambio de plan:", emailError)
        }
      }
      break
    }
    case "customer.subscription.deleted": {
      const subscription = event.data.object as {
        id: string
        customer: string | { id: string }
        current_period_end?: number
        metadata?: { accountId?: string; scheduledRenewal?: string }
      }
      // Pago programado cancelado antes de cobrarse (docs/165): solo se borra la marca.
      if (subscription.metadata?.scheduledRenewal === "1" && subscription.metadata.accountId) {
        const scheduled = await getScheduledRenewal(subscription.metadata.accountId)
        if (scheduled?.subscriptionId === subscription.id) {
          await verifyScheduledRenewal(subscription.metadata.accountId)
          break
        }
      }
      const customerId = typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id
      const accountId = await findAccountIdByStripeCustomer(customerId)
      // Solo termina el plan la suscripción que la cuenta tiene ahora (docs/242): al pagar de
      // inmediato o quitar un pago programado se cancela otra, y eso no debe dejarla en Foodie.
      if (accountId && (await getAccountSubscriptionId(accountId)) === subscription.id) {
        const previousPlanSlug = await getCurrentPlanSlug(accountId)
        await setPlanForAccount(accountId, FREE_PLAN_SLUG, {
          stripe_subscription_id: null,
          cancel_at_period_end: false,
          current_period_end: null,
        })
        // Antes no quedaba en el historial de plan (docs/301).
        await logPlanHistory({ accountId, from: previousPlanSlug, to: FREE_PLAN_SLUG, origin: "stripe_cancel" })
        // docs/457: la suscripción se interrumpió → la fundadora pierde su precio especial.
        await markFounderPriceLost(accountId).catch((e) => console.error("[api/webhooks/stripe] No se pudo anotar el fin del precio de fundadora:", e))
        try {
          await sendSubscriptionCancelledEmail({
            accountId,
            planSlug: previousPlanSlug,
            accessUntilUnixSeconds: subscription.current_period_end ?? null,
          })
          // Aviso al dueño del proyecto — pedido explícito, ver notify-billing.ts.
          await sendOwnerBillingNotification({
            event: "cancelled",
            accountId,
            fromPlanSlug: previousPlanSlug,
            toPlanSlug: FREE_PLAN_SLUG,
          })
        } catch (emailError) {
          console.error("[api/webhooks/stripe] Error mandando el correo de cancelación:", emailError)
        }
      }
      break
    }
    // Cobro confirmado de una factura (docs/165): activa al instante un pago programado.
    // Si este evento no está suscrito en Stripe, lo cubren /api/plan/renewal y el cron.
    case "invoice.paid": {
      const invoice = event.data.object as InvoiceLike & {
        customer?: string | { id: string } | null
        subscription?: string | { id: string } | null
        parent?: {
          subscription_details?: { subscription?: string | { id: string } | null; metadata?: Record<string, string> | null } | null
        } | null
      }
      const details = invoice.parent?.subscription_details
      const accountId = details?.metadata?.accountId
      const rawSub = details?.subscription ?? invoice.subscription
      const subscriptionId = typeof rawSub === "string" ? rawSub : rawSub?.id
      if (accountId && subscriptionId && (await getScheduledRenewal(accountId))?.subscriptionId === subscriptionId) {
        await verifyScheduledRenewal(accountId)
      }
      // Cobro hecho (docs/183): confirmación a la persona (correo + aviso en la app) y al
      // dueño, cada vez que Stripe cobra de verdad (no las facturas de $0).
      try {
        const customerId = typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id
        const payer = accountId || (customerId ? await findAccountIdByStripeCustomer(customerId) : null)
        const planFromMeta = details?.metadata?.planSlug
        const record = paidRecordFromInvoice(invoice, planFromMeta || (payer ? await getCurrentPlanSlug(payer) : null), Date.now())
        if (payer && record) await confirmPayment(payer, record)
      } catch (paymentError) {
        console.error("[api/webhooks/stripe] Error confirmando el cobro:", paymentError)
      }
      break
    }
    default:
      break
  }
  } catch (error) {
    console.error(`[api/webhooks/stripe] Error procesando ${event.type}; Stripe lo reintentará:`, error)
    await releaseStripeEvent(eventsDb, event.id)
    return NextResponse.json({ error: "No se pudo procesar el aviso." }, { status: 500 })
  }

  return NextResponse.json({ received: true })
}
