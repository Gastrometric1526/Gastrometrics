/**
 * Devoluciones (docs/457). La persona la pide desde Mi Plan; el dueño la resuelve a mano en
 * /admin → Números → «Reembolsos y cancelaciones». Las reglas viven en `lib/refund-policy.ts`.
 * Stripe no devuelve su comisión al reembolsar: el impacto real lo muestra /admin.
 */
import type { User } from "@supabase/supabase-js"
import { getSupabaseAdminClient } from "@/lib/supabase/admin"
import { getStripeClient, isStripeConfigured } from "@/lib/stripe/client"
import { refundEligibility, hasVerifiedRefundContract, type RefundKind, type RefundStatus } from "@/lib/refund-policy"
import { getPlanBySlug } from "@/lib/plans"
import { sendOwnerNotification } from "@/lib/services/notify-owner"
import { reconcileRefund, refundResolutionEnabled } from "@/lib/services/refund-reconciliation"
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
  first_payment: boolean | null
  eligible: boolean | null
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

// Explicitly project every field the resolver will need to persist BEFORE moving money.
// A wildcard SELECT on the legacy live schema succeeds while `note` is missing, then
// fails only after Stripe has already refunded/credited. Never allow that sequence.
const REFUND_COLUMNS = "id,account_id,email,plan_slug,billing_interval,kind,reason,invoice_id,payment_intent_id,amount_cents,currency,paid_at,first_payment,eligible,refundable_cents,status,refunded_cents,credit_cents,stripe_refund_id,resolved_by,resolved_at,note,created_at" as const

/** Tabla/columnas de las migraciones 0053/0056 todavía sin correr. */
export function isMissingTable(error: { code?: string; message?: string } | null | undefined): boolean {
  return !!error && (error.code === "42P01" || error.code === "42703" || error.code === "PGRST204" || error.code === "PGRST205" || /refund_requests/.test(error.message || ""))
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
  moneyEnabled?: boolean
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
    .select("id, kind, status, amount_cents, refunded_cents, credit_cents, currency, created_at, resolved_at, note,email,billing_interval,paid_at,first_payment,eligible")
    .eq("account_id", user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) return { guaranteeAvailable: false, guaranteeUntil: null, hasCharge: false, request: null, ready: false }
  const { data: plan } = await admin.from("account_plans").select("stripe_customer_id").eq("account_id", user.id).maybeSingle()
  const charge = plan?.stripe_customer_id && isStripeConfigured() ? await lastPaidCharge(plan.stripe_customer_id).catch(() => null) : null
  const guarantee = charge ? refundEligibility({ kind: "guarantee", firstPayment: charge.firstPayment, paidAt: charge.paidAt, amountCents: charge.amountCents, now }) : null
  const requestRow = last as unknown as RefundState["request"]
  const alreadyAsked = requestRow?.kind === "guarantee"
  return {
    guaranteeAvailable: Boolean(guarantee?.eligible) && !alreadyAsked,
    guaranteeUntil: charge?.firstPayment ? new Date(Date.parse(charge.paidAt) + 14 * 86_400_000).toISOString() : null,
    hasCharge: Boolean(charge),
    // `note` is only selected to verify the migrated contract; never send admin notes
    // to the customer's request-state endpoint.
    request: requestRow ? {
      id: requestRow.id, kind: requestRow.kind, status: requestRow.status,
      amount_cents: requestRow.amount_cents, refunded_cents: requestRow.refunded_cents, credit_cents: requestRow.credit_cents,
      currency: requestRow.currency, created_at: requestRow.created_at, resolved_at: requestRow.resolved_at,
    } : null,
    ready: true,
  }
}

export type CreateRefundResult = { ok: true; row: RefundRow } | { ok: false; reason: "no_charge" | "pending" | "not_ready" | "error" }

export async function createRefundRequest(user: User, kind: RefundKind, reason: string, now = Date.now()): Promise<CreateRefundResult> {
  const admin = getSupabaseAdminClient()
  const pending = await admin.from("refund_requests").select("id,note,email,billing_interval,paid_at,first_payment,eligible").eq("account_id", user.id).eq("status", "pending").limit(1)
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
    footnote: "Solicitud pendiente de revisión. La ejecución monetaria en GastroMetrics está suspendida hasta verificar la conciliación; no se ha enviado dinero.",
    label: "devolución",
    url: adminAccountUrl({ userId: user.id }),
  }).catch(() => undefined)
  return { ok: true, row }
}

export type RefundAction = "full" | "partial" | "credit" | "reject"
export type ResolveResult = { ok: true; row: RefundRow } | { ok: false; error: string; status: number; code?: string }

export async function resolveRefund(id: string, action: RefundAction, opts: { amountCents?: number; note?: string; by: string }): Promise<ResolveResult> {
  const admin = getSupabaseAdminClient()
  const { data, error } = await admin.from("refund_requests").select(REFUND_COLUMNS).eq("id", id).maybeSingle()
  if (error) return { ok: false, error: "No se pudo verificar el registro completo de devolución. No se realizó ninguna operación.", status: isMissingTable(error) ? 503 : 500 }
  const row = data as unknown as RefundRow | null
  if (!row) return { ok: false, error: "No existe.", status: 404 }
  if (row.status !== "pending") return { ok: false, error: "Ya se resolvió.", status: 409 }
  // External Stripe mutations are deliberately unavailable until an atomic claim,
  // idempotency across action types and reconciliation after ambiguous responses
  // are verified. Preserve the request pending; don't cancel subscriptions, credit,
  // refund, or record money as moved. The support workflow can review the charge.
  if (action !== "reject") {
    if (!refundResolutionEnabled()) return {
      ok: false, status: 503, code: "refund_money_resolution_paused",
      error: "La ejecución monetaria está temporalmente suspendida."
    }
    if (!hasVerifiedRefundContract(row)) return {ok:false,status:409,error:"Solicitud histórica o incompleta.",code:"refund_review_unverified"}
    const amount = action === "full" ? row.amount_cents : opts.amountCents
    if (!Number.isSafeInteger(amount) || !amount || amount <= 0 || amount > row.amount_cents) return {ok:false,status:400,error:"Monto inválido."}
    try {
      if (!(await reconcileRefund(row,action,amount,opts.by,opts.note))) return {ok:false,status:409,error:"Conciliación pendiente. No vuelva a ejecutar con otro importe.",code:"refund_reconciliation_pending"}
      const {data:saved,error:saveError}=await admin.from("refund_requests").select(REFUND_COLUMNS).eq("id",id).maybeSingle()
      if (saveError || !saved) throw Error("refund_read_after_finish")
      return {ok:true,row:saved as unknown as RefundRow}
    } catch { return {ok:false,status:409,error:"La operación requiere conciliación. No se confirma ningún pago sin verificar Stripe.",code:"refund_reconciliation_pending"} }
  }
  if (!hasVerifiedRefundContract(row)) return { ok: false, error: "Solicitud histórica o incompleta. Revisa el cobro y su historial de forma asistida; no se realizó ninguna operación.", status: 409, code: "refund_review_unverified" }
  // Explicit human rejection is non-monetary, and allowed only for a complete,
  // untouched pending record. Compare-and-set prevents a concurrent rejection or
  // a recorded resolution from being overwritten. Never record a refund as paid.
  const patch: Partial<RefundRow> = {
    status: "rejected", resolved_by: opts.by, resolved_at: new Date().toISOString(), note: opts.note?.slice(0, 1000) || null,
  }
  const { data: saved, error: saveError } = await admin.from("refund_requests").update(patch as never)
    .eq("id", id).eq("status", "pending").eq("refunded_cents", 0).eq("credit_cents", 0)
    .is("stripe_refund_id", null).is("resolved_at", null).is("resolved_by", null)
    .select(REFUND_COLUMNS).maybeSingle()
  if (saveError) return { ok: false, error: "No se pudo guardar la revisión. No se movió dinero.", status: 500 }
  if (!saved) return { ok: false, error: "La solicitud cambió. Vuelve a revisar su estado.", status: 409 }
  return { ok: true, row: saved as unknown as RefundRow }
}

export async function listRefundRequests(): Promise<{ ready: boolean; rows: RefundRow[] }> {
  const { data, error } = await getSupabaseAdminClient().from("refund_requests").select(REFUND_COLUMNS).order("created_at", { ascending: false }).limit(500)
  if (error) return { ready: false, rows: [] }
  return { ready: true, rows: (data ?? []) as unknown as RefundRow[] }
}
