import { getPlanBySlug } from "@/lib/plans"

export interface SnapshotPlanRow {
  plan_slug: string | null
  plan_expires_at: string | null
  cancel_at_period_end?: boolean | null
  current_period_end?: string | null
}
export type SnapshotCapabilities = { recipes: true; inventory: boolean; menus: boolean }

/** Offline is operational access, not an owner backup/export. The same canonical
 * plan matrix applies. Invalid or expired paid entitlement never unlocks modules. */
export function snapshotEntitlement(row:SnapshotPlanRow|null,now=Date.now()){
  const assigned=row?.plan_expires_at
  const cancellation=row?.cancel_at_period_end?row.current_period_end:null
  const endTimes=[assigned,cancellation].filter((v):v is string=>typeof v==="string").map(Date.parse)
  const invalid=endTimes.some(v=>!Number.isFinite(v))||Boolean(row?.cancel_at_period_end&&!cancellation)
  const endsAt=endTimes.length&&!invalid?Math.min(...endTimes):null
  const expired=invalid||(endsAt!==null&&endsAt<=now)
  const plan=getPlanBySlug(expired?"foodie":row?.plan_slug)
  const capabilities:SnapshotCapabilities={recipes:true,inventory:plan.unlockedFeatures.includes("inventory"),menus:plan.unlockedFeatures.includes("menus")}
  // Limit stored premium data to any known assignment/cancellation end.
  const validUntil=plan.slug!=="foodie"&&endsAt!==null?endsAt:null
  return {planSlug:plan.slug,capabilities,validUntil}
}
