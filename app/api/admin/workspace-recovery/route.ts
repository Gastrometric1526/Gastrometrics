import { NextResponse } from "next/server"
import { getAdminIdentity } from "@/lib/admin-auth"
import { getAdminMember } from "@/lib/admin/members-server"
import { supportRecoveryEnabled, recoveryRpc } from "@/lib/services/workspace-recovery"
import { isRecoveryUuid, normalizeWorkspaceRecovery } from "@/lib/admin/workspace-recovery"

export const dynamic = "force-dynamic"
export const maxDuration = 60

// An emergency-code session is not an attributable owner account for this sensitive operation.
async function ownerIdentity(): Promise<{ error: NextResponse } | { email: string }> {
  const identity = await getAdminIdentity()
  if (!identity) return { error: json({ error: "unauthorized" }, 401) }
  if (identity.kind !== "account") return { error: json({ error: "owner_account_required" }, 403) }
  const { ready, member } = await getAdminMember(identity.email)
  if (!ready || member?.role !== "owner" || member.status !== "active") return { error: json({ error: "owner_account_required" }, 403) }
  return { email: identity.email }
}

// Separate explicit rollout gate. Never infer enablement from presence of a snapshot,
// installation of SQL or the ordinary user recovery gate. Production stays paused.
const adminRestoreEnabled = supportRecoveryEnabled
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } })

export async function GET(request: Request) {
  const who = await ownerIdentity()
  if ("error" in who) return who.error
  const accountId = new URL(request.url).searchParams.get("userId")
  if (!isRecoveryUuid(accountId)) return json({ error: "invalid_account" }, 400)
  try {
    const raw = await recoveryRpc("admin_workspace_recovery_status", { p_account: accountId, p_actor_email: who.email })
    const status = normalizeWorkspaceRecovery(raw, accountId, adminRestoreEnabled())
    if (status) return json(status)
  } catch {
    // Missing migration/permissions/schema or invalid backend data are not an empty backup.
  }
  return json({ accountId, serverNow: new Date().toISOString(), state: "unavailable", point: null, accountDeletion: null, restoreEnabled: false })
}

export async function POST(request: Request) {
  const who = await ownerIdentity()
  if ("error" in who) return who.error
  if (!adminRestoreEnabled()) return json({ error: "restore_paused" }, 503)
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return json({ error: "invalid_content_type" }, 415)
  const body = await request.json().catch(() => null)
  if (body?.action !== "restore" || !isRecoveryUuid(body.userId) || !isRecoveryUuid(body.recoveryId) ||
      typeof body.confirmEmail !== "string" || !body.confirmEmail.trim() || body.confirmEmail.length > 254)
    return json({ error: "invalid_request" }, 400)
  try {
    // Refuse an older schema (0074 does not return the Settings confirmation marker).
    const raw = await recoveryRpc("admin_workspace_recovery_status", { p_account: body.userId, p_actor_email: who.email })
    const status = normalizeWorkspaceRecovery(raw, body.userId, true)
    if (!status || !status.restoreEnabled || status.point?.id !== body.recoveryId) return json({ error: "restore_unavailable" }, 409)
    // SQL rechecks current owner, target email, account existence, same-account point,
    // expiration and write conflicts and writes the admin audit in the same transaction.
    const restored = await recoveryRpc("admin_workspace_restore_verified", {
      p_account: body.userId, p_recovery: body.recoveryId, p_actor_email: who.email,
      p_confirm_email: body.confirmEmail.trim(),
    })
    if (restored === true) return json({ ok: true })
  } catch {
    // Do not leak database errors, input data or suggest retrying an uncertain mutation.
  }
  return json({ error: "restore_unconfirmed" }, 409)
}
