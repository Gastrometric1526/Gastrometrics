import { Resend } from "resend"
import { getSupabaseAdminClient } from "@/lib/supabase/admin"
import { CONTACT_EMAIL } from "@/lib/site-links"
import { CHECKIN_EMAIL_TYPE } from "@/lib/founder-checkin"

/**
 * Read-only summary, only the admin/cron endpoint can invoke it.
 * Historical rows predate provider IDs, so do not equate them to delivery. Sample provider
 * events via list, not retrieve bodies; never return recipients, subjects or provider IDs.
 */
type ProviderEvent = { id: string; last_event: string }
export type FounderDeliveryAudit =
  | { available: false; reason: string; replyTo: string }
  | { available: true; replyTo: string; counts: Record<string, number>; provider: { sampled: number; counts: Record<string, number>; unmatchedRecentAccepted: number; reason: string | null } }

export async function founderDeliveryAudit(existingSample?: readonly ProviderEvent[] | null): Promise<FounderDeliveryAudit> {
  const admin = getSupabaseAdminClient()
  const statuses = ["reserved", "accepted", "needs_review"] as const
  const counts: Record<string, number> = {}
  for (const status of [...statuses, "legacy"] as const) {
    const query = admin.from("engagement_emails_sent").select("id", { count: "exact", head: true }).eq("email_type", CHECKIN_EMAIL_TYPE)
    const result = await (status === "legacy" ? query.is("delivery_status", null) : query.eq("delivery_status", status))
    if (result.error || result.count === null) return { available: false, reason: "audit_unavailable", replyTo: CONTACT_EMAIL }
    counts[status] = result.count
  }
  const sample = await admin.from("engagement_emails_sent").select("provider_email_id")
    .eq("email_type", CHECKIN_EMAIL_TYPE).eq("delivery_status", "accepted").order("sent_at", { ascending: false }).limit(100)
  const ids = new Set((sample.data || []).map((r: { provider_email_id?: string }) => r.provider_email_id).filter(Boolean))
  const providerCounts: Record<string, number> = {}
  let sampled = 0
  let reason: string | null = null
  if (sample.error) reason = "audit_sample_unavailable"
  else if (!process.env.RESEND_API_KEY) reason = "provider_not_configured"
  else if (existingSample === null) reason = "provider_unavailable_or_restricted"
  else if (existingSample) {
    for (const row of existingSample) {
      if (!ids.has(row.id)) continue
      sampled++
      providerCounts[row.last_event] = (providerCounts[row.last_event] || 0) + 1
    }
  } else if (ids.size) {
    try {
      const result = await new Resend(process.env.RESEND_API_KEY).emails.list({ limit: 100 })
      if (result.error || !result.data) reason = "provider_unavailable_or_restricted"
      else for (const row of result.data.data) {
        if (!ids.has(row.id)) continue
        sampled++
        providerCounts[row.last_event] = (providerCounts[row.last_event] || 0) + 1
      }
    } catch { reason = "provider_unavailable_or_restricted" }
  }
  return {
    available: true, replyTo: CONTACT_EMAIL, counts,
    provider: { sampled, counts: providerCounts, unmatchedRecentAccepted: Math.max(0, ids.size - sampled), reason },
  }
}
