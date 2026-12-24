import { NextResponse } from "next/server"
import { getSupabaseServerClient } from "@/lib/supabase/server"
import { ownerTeamAccess } from "@/lib/team-owner-access"
import { reduceTeamActivity, TEAM_ACTIVITY_ACTION_LABELS, TEAM_ACTIVITY_MODULE_LABELS, type ActivitySource } from "@/lib/services/team-activity"

export const dynamic = "force-dynamic"

// Authenticated user session + explicit owner filter + underlying RLS. No service role,
// no caller-supplied owner ID, no account/global activity or content/metadata projection.
export async function GET(request: Request) {
  const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } })
  const supabase = getSupabaseServerClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) return json({ error: "unauthenticated" }, 401)
  try {
    const { data: plan, error: planError } = await supabase.from("account_plans").select("plan_slug,plan_expires_at,extra_team_seats").eq("account_id", user.id).maybeSingle()
    if (planError) throw planError
    if (!ownerTeamAccess(plan).teamActive) return json({ error: "team_plan_required" }, 403)
    const { data: businessRows, error: businessError } = await supabase.from("businesses").select("id,name").eq("owner_id", user.id).order("name")
    if (businessError) throw businessError
    const businesses = businessRows ?? []
    const scope = new URL(request.url).searchParams.get("business")
    if (scope && !businesses.some(b => b.id === scope)) return json({ error: "not_owner" }, 403)
    const owned = scope ? businesses.filter(b => b.id === scope) : businesses
    if (!owned.length) return json({ businesses, events: [] })
    // The JSON-path projection is deliberately narrower than metadata; the
    // generated Supabase type parser recursively expands Json for this select.
    // Keep this one query dynamically typed and validate only the projected fields.
    const activitySource = supabase.from("activity_log") as unknown as {select:(columns:string)=>any}
    const [activity, roster] = await Promise.all([
      activitySource
        .select("id,business_id,user_id,user_name,module,action,entity_label,created_at,receipt_line_count:metadata->lineCount,receipt_unknown_prices:metadata->unknownPriceLines,receipt_stock_applied:metadata->stockApplied")
        .in("business_id", owned.map(b => b.id)).neq("user_id", user.id)
        .in("module", Object.keys(TEAM_ACTIVITY_MODULE_LABELS)).in("action", Object.keys(TEAM_ACTIVITY_ACTION_LABELS))
        .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(50),
      supabase.from("team_members").select("invited_user_id,name").eq("owner_id", user.id),
    ])
    if (activity.error || roster.error) throw activity.error ?? roster.error
    const events = reduceTeamActivity((activity.data ?? []) as ActivitySource[], owned, roster.data ?? [], user.id)
    return json({ businesses, events })
  } catch (error) {
    console.error("[api/team/activity] failed to load owner feed", error)
    return json({ error: "unavailable" }, 500)
  }
}
