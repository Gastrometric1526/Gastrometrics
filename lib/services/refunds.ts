/**
 * Devoluciones (docs/457). La persona la pide desde Mi Plan; el dueño la resuelve a mano en
 * /admin → Números → «Reembolsos y cancelaciones». Las reglas viven en `lib/refund-policy.ts`.
 * Stripe no devuelve su comisión al reembolsar: el impacto real lo muestra /admin.
 */
import type { User } from "@supabase/supabase-js"
import { getSupabaseAdminClient } from "@/lib/supabase/admin"
import { getStripeClient, isStripeConfigured } from "@/lib/stripe/client"
import { refundEligibility, type RefundKind, type RefundStatus } from "@/lib/refund-policy"
import { getPlanBySlug } from "@/lib/plans"
import { sendOwnerNotification } from "@/lib/services/notify-owner"
import { adminAccountUrl } from "@/lib/admin/open-account"

export interface RefundRow {
  id: string
  account_id: string | null
  email: string | null
  plan_slug: string | null
  billing_interval: string | null
  kind: RefundKind
  reason: string | null
  invoice_id: string | null
  payment_intent_id: string | null
  amount_cents: number
  currency: string
  paid_at: string | null
  first_payment: boolean
  eligible: boolean
  refundable_cents: number
  status: RefundStatus
  refunded_cents: number
  credit_cents: number
  stripe_refund_id: string | null
  resolved_by: string | null
  resolved_at: string | null
  note: string | null
  created_at: string
}

/** Tabla de la migración 0053 todavía sin correr. */
export function isMissingTable(error: { code?: string; message?: string } | null | undefined): boolean {
  return !!error && (error.code === "42P01" || error.code === "PGRST205" || /refund_requests/.test(error.message || ""))
}

interface PaidCharge {
  invoiceId: string
  paymentIntentId: string | null
  amountCents: number
  currency: string
  paidAt: string
  firstPayment: boolean
  interval: string | null
}

/** El último cobro real de la cuenta (factura pagada con monto) y si fue el primero. */
async function lastPaidCharge(customerId: string): Promise<PaidCharge | null> {
  const stripe = getStripeClient()
  const list = await stripe.invoices.list({ customer: customerId, status: "paid", limit: 100 })
  // Una factura pagada con saldo tiene amount_paid 0: para saber si hubo cobro se mira `total` (docs/242).
  const paid = list.data.filter((inv) => (inv.total ?? 0) > 0).sort((a, b) => b.created - a.created)
  const last = paid[0]
  if (!last?.id) return null
  let paymentIntentId: string | null = null
  try {
    const payments = await stripe.invoicePayments.list({ invoice: last.id, status: "paid", limit: 5 })
    const pi = payments.data.find((p) => p.payment?.payment_intent)?.payment?.payment_intent
    paymentIntentId = typeof pi === "string" ? pi : pi?.id ?? null
  } catch (error) {
    console.error("[refunds] No se pudo leer el pago de la factura:", error)
  }
  const line = last.lines?.data?.[0] as { pricing?: unknown; period?: unknown; price?: { recurring?: { interval?: string } } } | undefined
  return {
    invoiceId: last.id,
    paymentIntentId,
    amountCents: last.amount_paid && last.amount_paid > 0 ? last.amount_paid : 0,
    currency: last.currency || "usd",
    paidAt: new Date(((last.status_transitions?.paid_at as number | null) ?? last.created) * 1000).toISOString(),
    firstPayment: paid.length === 1 && !list.has_more,
    interval: line?.price?.recurring?.interval ?? null,
  }
}

export interface RefundState {
  /** Puede pedir la garantía ahora mismo. */
  guaranteeAvailable: boolean
  guaranteeUntil: string | null
  hasCharge: boolean
  request: Pick<RefundRow, "id" | "kind" | "status" | "amount_cents" | "refunded_cents" | "credit_cents" | "currency" | "created_at" | "resolved_at"> | null
  ready: boolean
}

export async function refundStateFor(user: User, now = Date.now()): Promise<RefundState> {
  const admin = getSupabaseAdminClient()
  const { data: last, error } = await admin
    .from("refund_requests")
    .select("id, kind, status, amount_cents, refunded_cents, credit_cents, currency, created_at, resolved_at")
    .eq("account_id", user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error && isMissingTable(error)) return { guaranteeAvailable: false, guaranteeUntil: null, hasCharge: false, request: null, ready: false }
  const { data: plan } = await admin.from("account_plans").select("stripe_customer_id").eq("account_id", user.id).maybeSingle()
  const charge = plan?.stripe_customer_id && isStripeConfigured() ? await lastPaidCharge(plan.stripe_customer_id).catch(() => null) : null
  const guarantee = charge ? refundEligibility({ kind: "guarantee", firstPayment: charge.firstPayment, paidAt: charge.paidAt, amountCents: charge.amountCents, now }) : null
  const alreadyAsked = (last as RefundRow | null)?.kind === "guarantee"
  return {
    guaranteeAvailable: Boolean(guarantee?.eligible) && !alreadyAsked,
    guaranteeUntil: charge?.firstPayment ? new Date(Date.parse(charge.paidAt) + 14 * 86_400_000).toISOString() : null,
    hasCharge: Boolean(charge),
    request: (last as RefundState["request"]) ?? null,
    ready: true,
  }
}

export type CreateRefundResult = { ok: true; row: RefundRow } | { ok: false; reason: "no_charge" | "pending" | "not_ready" | "error" }

export async function createRefundRequest(user: User, kind: RefundKind, reason: string, now = Date.now()): Promise<CreateRefundResult> {
  const admin = getSupabaseAdminClient()
  const pending = await admin.from("refund_requests").select("id").eq("account_id", user.id).eq("status", "pending").limit(1)
  if (pending.error) return { ok: false, reason: isMissingTable(pending.error) ? "not_ready" : "error" }
  if ((pending.data ?? []).length > 0) return { ok: false, reason: "pending" }
  const { data: plan } = await admin.from("account_plans").select("plan_slug, stripe_customer_id").eq("account_id", user.id).maybeSingle()
  if (!plan?.stripe_customer_id || !isStripeConfigured()) return { ok: false, reason: "no_charge" }
  const charge = await lastPaidCharge(plan.stripe_customer_id).catch(() => null)
  if (!charge || charge.amountCents <= 0) return { ok: false, reason: "no_charge" }
  const policy = refundEligibility({ kind, firstPayment: charge.firstPayment, paidAt: charge.paidAt, amountCents: charge.amountCents, now })
  const { data, error } = await admin
    .from("refund_requests")
    .insert({
      account_id: user.id,
      email: user.email ?? null,
      plan_slug: plan.plan_slug ?? null,
      billing_interval: charge.interval,
      kind,
      reason: reason.slice(0, 2000) || null,
      invoice_id: charge.invoiceId,
      payment_intent_id: charge.paymentIntentId,
      amount_cents: charge.amountCents,
      currency: charge.currency,
      paid_at: charge.paidAt,
      first_payment: charge.firstPayment,
      eligible: policy.eligible,
      refundable_cents: policy.refundableCents,
    } as never)
    .select("*")
    .single()
  if (error || !data) return { ok: false, reason: isMissingTable(error) ? "not_ready" : "error" }
  const row = data as unknown as RefundRow
  await sendOwnerNotification({
    topic: "billing",
    subject: `Solicitud de devolución: $${(row.amount_cents / 100).toFixed(2)} (${row.eligible ? "dentro de la política" : "fuera de la política"})`,
    rows: [
      ["Cuenta", row.email],
      ["Plan", getPlanBySlug(row.plan_slug || "")?.name ?? row.plan_slug],
      ["Motivo", kind],
      ["Detalle", row.reason],
    ],
    footnote: "Se aprueba o rechaza a mano en /admin → Números → Reembolsos y cancelaciones.",
    label: "devolución",
    url: adminAccountUrl({ userId: user.id }),
  }).catch(() => undefined)
  return { ok: true, row }
}

export type RefundAction = "full" | "partial" | "credit" | "reject"
export type ResolveResult = { ok: true; row: RefundRow } | { ok: false; error: string; status: number }

export async function resolveRefund(id: string, action: RefundAction, opts: { amountCents?: number; note?: string; by: string }): Promise<ResolveResult> {
  const admin = getSupabaseAdminClient()
  const { data, error } = await admin.from("refund_requests").select("*").eq("id", id).maybeSingle()
  if (error) return { ok: false, error: "No se pudo leer la solicitud.", status: 500 }
  const row = data as unknown as RefundRow | null
  if (!row) return { ok: false, error: "No existe.", status: 404 }
  if (row.status !== "pending") return { ok: false, error: "Ya se resolvió.", status: 409 }
  const stripe = getStripeClient()
  const patch: Partial<RefundRow> = { resolved_by: opts.by, resolved_at: new Date().toISOString(), note: opts.note?.slice(0, 1000) || null }
  const amount = action === "full" ? row.amount_cents : Math.round(opts.amountCents ?? 0)
  if (action !== "reject" && action !== "full" && !(amount > 0 && amount <= row.amount_cents)) {
    return { ok: false, error: "Monto inválido.", status: 400 }
  }
  try {
    if (action === "full" || action === "partial") {
      if (!row.payment_intent_id) return { ok: false, error: "Ese cobro se pagó con saldo: ofrece crédito.", status: 409 }
      const refund = await stripe.refunds.create({ payment_intent: row.payment_intent_id, amount, metadata: { refundRequestId: row.id } }, { idempotencyKey: `refund-request-${row.id}` })
      Object.assign(patch, { status: action === "full" ? "refunded_full" : "refunded_partial", refunded_cents: amount, stripe_refund_id: refund.id })
      // Garantía o renovación accidental devueltas por completo: vuelve a Foodie al momento (el
      // webhook de la baja lo aplica). Un cobro duplicado no toca la suscripción.
      if (action === "full" && (row.kind === "guarantee" || row.kind === "accidental_renewal") && row.account_id) {
        const { data: plan } = await admin.from("account_plans").select("stripe_subscription_id").eq("account_id", row.account_id).maybeSingle()
        if (plan?.stripe_subscription_id) await stripe.subscriptions.cancel(plan.stripe_subscription_id).catch((e) => console.error("[refunds] No se pudo cancelar la suscripción:", e))
      }
    } else if (action === "credit") {
      const { data: plan } = await admin.from("account_plans").select("stripe_customer_id").eq("account_id", row.account_id || "").maybeSingle()
      if (!plan?.stripe_customer_id) return { ok: false, error: "La cuenta ya no tiene cliente en Stripe.", status: 409 }
      // Saldo negativo = crédito a favor en la próxima factura.
      await stripe.customers.createBalanceTransaction(plan.stripe_customer_id, { amount: -amount, currency: row.currency || "usd", description: `GastroMetrics: crédito por la solicitud ${row.id}` }, { idempotencyKey: `refund-credit-${row.id}` })
      Object.assign(patch, { status: "credited", credit_cents: amount })
    } else {
      Object.assign(patch, { status: "rejected" })
    }
  } catch (e) {
    console.error("[refunds] Stripe rechazó la operación:", e)
    return { ok: false, error: "Stripe no pudo hacerlo. Revisa el cobro en Stripe.", status: 502 }
  }
  const { data: saved, error: saveError } = await admin.from("refund_requests").update(patch as never).eq("id", id).select("*").single()
  if (saveError || !saved) return { ok: false, error: "Se hizo en Stripe pero no se pudo guardar aquí. Revisa la solicitud.", status: 500 }
  return { ok: true, row: saved as unknown as RefundRow }
}

export async function listRefundRequests(): Promise<{ ready: boolean; rows: RefundRow[] }> {
  const { data, error } = await getSupabaseAdminClient().from("refund_requests").select("*").order("created_at", { ascending: false }).limit(500)
  if (error) return { ready: !isMissingTable(error), rows: [] }
  return { ready: true, rows: (data ?? []) as unknown as RefundRow[] }
}
