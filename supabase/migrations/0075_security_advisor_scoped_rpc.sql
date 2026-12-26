-- 0075 — Security Advisor: close anonymous/direct helper execution and scope the lock RPC.
-- Review based on full canonical chain through 0073 and live Advisor's 55 warnings.
-- No customer-data writes, privilege expansion, feature entitlement or recovery/WAF changes.
-- Apply only after candidate/staging validation; not applied in production by this audit.
-- Every named legacy PUBLIC policy below requires an authenticated actor via auth.uid()
-- or a caller-scoped membership/owner helper. Keep its exact USING/WITH CHECK expression;
-- restrict roles explicitly before revoking anonymous helper execution, so anon reads of
-- private tables keep returning zero rows rather than failing evaluating a function ACL.
-- service_role retained to preserve server semantics; it already bypasses RLS in Supabase.
-- Abort transaction if a required policy/function has drifted or has been removed.
begin;

-- Canonical trigger contracts: abort if missing, extra, or disabled.
DO $gm$ BEGIN
 IF EXISTS (WITH expected(name,fingerprint) AS (VALUES ('dish_name_mappings','ee7f2d8216a898537413a703a147af2a'),('ingredients','d16172ec3518d03c7dcabbfd48a56443'),('pos_column_mappings','b6ef8df3574f16c33b90a38cc0e21cd9'),('sales_imports','7fb1c95e0c68f7b7e4aee90592f0435f')), actual AS (SELECT e.name,CASE WHEN to_regclass('public.'||e.name) IS NULL THEN 'ABSENT' ELSE md5(coalesce((SELECT jsonb_agg(jsonb_build_array(t.tgname,t.tgenabled::text,pg_catalog.pg_get_triggerdef(t.oid,false)) ORDER BY t.tgname) FROM pg_catalog.pg_trigger t WHERE t.tgrelid=to_regclass('public.'||e.name) AND NOT t.tgisinternal),'[]'::jsonb)::text) END AS fingerprint FROM expected e) SELECT 1 FROM expected e JOIN actual a USING(name) WHERE e.fingerprint IS DISTINCT FROM a.fingerprint) THEN RAISE EXCEPTION 'GastroMetrics 0075 trigger catalog drift'; END IF;
END $gm$;
alter policy "activity_log_insert" on public."activity_log" to authenticated, service_role;
alter policy "activity_log_select" on public."activity_log" to authenticated, service_role;
alter policy "business_invites_owner_manage" on public."business_invites" to authenticated, service_role;
alter policy "business_members_owner_manage" on public."business_members" to authenticated, service_role;
alter policy "businesses_member_select" on public."businesses" to authenticated, service_role;
alter policy "dish_name_mappings_member_delete" on public."dish_name_mappings" to authenticated, service_role;
alter policy "dish_name_mappings_member_select" on public."dish_name_mappings" to authenticated, service_role;
alter policy "dish_name_mappings_member_update" on public."dish_name_mappings" to authenticated, service_role;
alter policy "dish_name_mappings_member_write" on public."dish_name_mappings" to authenticated, service_role;
alter policy "dish_name_mappings_owner_all" on public."dish_name_mappings" to authenticated, service_role;
alter policy "ingredients_member_delete" on public."ingredients" to authenticated, service_role;
alter policy "ingredients_member_select" on public."ingredients" to authenticated, service_role;
alter policy "ingredients_member_update" on public."ingredients" to authenticated, service_role;
alter policy "ingredients_member_write" on public."ingredients" to authenticated, service_role;
alter policy "ingredients_owner_all" on public."ingredients" to authenticated, service_role;
alter policy "inventory_items_member_delete" on public."inventory_items" to authenticated, service_role;
alter policy "inventory_items_member_select" on public."inventory_items" to authenticated, service_role;
alter policy "inventory_items_member_update" on public."inventory_items" to authenticated, service_role;
alter policy "inventory_items_member_write" on public."inventory_items" to authenticated, service_role;
alter policy "inventory_items_owner_all" on public."inventory_items" to authenticated, service_role;
alter policy "inventory_snapshots_member_delete" on public."inventory_snapshots" to authenticated, service_role;
alter policy "inventory_snapshots_member_select" on public."inventory_snapshots" to authenticated, service_role;
alter policy "inventory_snapshots_member_update" on public."inventory_snapshots" to authenticated, service_role;
alter policy "inventory_snapshots_member_write" on public."inventory_snapshots" to authenticated, service_role;
alter policy "inventory_snapshots_owner_all" on public."inventory_snapshots" to authenticated, service_role;
alter policy "invoices_member_delete" on public."invoices" to authenticated, service_role;
alter policy "invoices_member_update" on public."invoices" to authenticated, service_role;
alter policy "invoices_member_write" on public."invoices" to authenticated, service_role;
alter policy "invoices_owner_all" on public."invoices" to authenticated, service_role;
alter policy "menus_member_delete" on public."menus" to authenticated, service_role;
alter policy "menus_member_select" on public."menus" to authenticated, service_role;
alter policy "menus_member_update" on public."menus" to authenticated, service_role;
alter policy "menus_member_write" on public."menus" to authenticated, service_role;
alter policy "menus_owner_all" on public."menus" to authenticated, service_role;
alter policy "pos_column_mappings_member_delete" on public."pos_column_mappings" to authenticated, service_role;
alter policy "pos_column_mappings_member_select" on public."pos_column_mappings" to authenticated, service_role;
alter policy "pos_column_mappings_member_update" on public."pos_column_mappings" to authenticated, service_role;
alter policy "pos_column_mappings_member_write" on public."pos_column_mappings" to authenticated, service_role;
alter policy "pos_column_mappings_owner_all" on public."pos_column_mappings" to authenticated, service_role;
alter policy "pos_data_owner_all" on public."pos_data" to authenticated, service_role;
alter policy "products_member_delete" on public."products" to authenticated, service_role;
alter policy "products_member_select" on public."products" to authenticated, service_role;
alter policy "products_member_update" on public."products" to authenticated, service_role;
alter policy "products_member_write" on public."products" to authenticated, service_role;
alter policy "products_owner_all" on public."products" to authenticated, service_role;
alter policy "purchase_orders_member_delete" on public."purchase_orders" to authenticated, service_role;
alter policy "purchase_orders_member_select" on public."purchase_orders" to authenticated, service_role;
alter policy "purchase_orders_member_update" on public."purchase_orders" to authenticated, service_role;
alter policy "purchase_orders_member_write" on public."purchase_orders" to authenticated, service_role;
alter policy "purchase_orders_owner_all" on public."purchase_orders" to authenticated, service_role;
alter policy "recipes_member_delete" on public."recipes" to authenticated, service_role;
alter policy "recipes_member_select" on public."recipes" to authenticated, service_role;
alter policy "recipes_member_update" on public."recipes" to authenticated, service_role;
alter policy "recipes_member_write" on public."recipes" to authenticated, service_role;
alter policy "recipes_owner_all" on public."recipes" to authenticated, service_role;
alter policy "recipes_trash_owner_all" on public."recipes_trash" to authenticated, service_role;
alter policy "sales_imports_member_delete" on public."sales_imports" to authenticated, service_role;
alter policy "sales_imports_member_select" on public."sales_imports" to authenticated, service_role;
alter policy "sales_imports_member_update" on public."sales_imports" to authenticated, service_role;
alter policy "sales_imports_member_write" on public."sales_imports" to authenticated, service_role;
alter policy "sales_imports_owner_all" on public."sales_imports" to authenticated, service_role;
alter policy "team_members_owner_all" on public."team_members" to authenticated, service_role;

-- Trigger functions are never intentional RPCs. Existing installed triggers execute
-- with their own SECURITY DEFINER owner; direct EXECUTE is not needed by client roles.
revoke execute on function public.block_locked_business_write(), public.check_merma_write_access(),
  public.grant_dashboard_members_on_new_business(), public.guard_pos_member_mutation(),
  public.handle_new_user(), public.stamp_business_owner() from public, anon, authenticated;
-- These helpers were publicly callable with arbitrary owner/user UUID parameters.
-- Only SECURITY DEFINER membership/locking helpers call them; no policy directly invokes
-- them and no application RPC references them (verified on the exact candidate).
revoke execute on function public.owner_business_limit(uuid), public.owner_seat_limit(uuid),
  public.owner_team_active(uuid), public.member_has_seat(uuid,uuid) from public, anon, authenticated;
-- Supabase service role is trusted backend; keep its historical implicit execution.
grant execute on function public.block_locked_business_write(), public.check_merma_write_access(),
  public.grant_dashboard_members_on_new_business(), public.guard_pos_member_mutation(),
  public.handle_new_user(), public.stamp_business_owner(), public.owner_business_limit(uuid),
  public.owner_seat_limit(uuid), public.owner_team_active(uuid), public.member_has_seat(uuid,uuid) to service_role;
-- Legacy staff-row helper was superseded by pos_member_read_scope/pos_member_write_scope (0054).
-- Retain function for compatibility, but no direct client execution is needed.
revoke execute on function public.member_reads_staff_row(text,text) from public, anon, authenticated;
grant execute on function public.member_reads_staff_row(text,text) to service_role;
-- 0005 migrated business IDs to text and rebuilt all policies; this obsolete UUID overload
-- still compares text = uuid and no app or policy depends on it. RESTRICT, never CASCADE.
drop function if exists public.is_business_owner(uuid) restrict;

-- Lock state is account-plan metadata; direct calls with an unrelated business ID
-- now return false, indistinguishable from an unknown ID. The owner and assigned
-- currently-entitled member retain the same state; internal auth predicates still
-- fail closed for absent membership/seat or a locked business. The service backend
-- may still check a lock without JWT subject. SECURITY DEFINER is necessary to bypass
-- recursive RLS lookup; keep a pinned search path and qualify all referenced objects.
create or replace function public.business_is_locked(target_business_id text)
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
  select case when auth.uid() is not null and not exists (
    select 1 from public.businesses b where b.id=target_business_id
      and (b.owner_id=auth.uid() or (
        exists(select 1 from public.business_members bm where bm.business_id=b.id and bm.user_id=auth.uid())
        and public.owner_team_active(b.owner_id) and public.member_has_seat(b.owner_id,auth.uid())
      ))
  ) then false else coalesce((
    select ranked.position > public.owner_business_limit(ranked.owner_id)
    from (
      select id, owner_id, row_number() over (partition by owner_id order by created_at,id) as position
      from public.businesses
      where owner_id=(select owner_id from public.businesses where id=target_business_id)
    ) ranked where ranked.id=target_business_id
  ),false) end;
$$;

-- Keep membership at canonical 0037 seat/lock semantics when historical migrations are replayed.
-- Preserve existing owner policy predicates.
create or replace function public.is_business_member(target_business_id text)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from business_members bm
    join businesses b on b.id = bm.business_id
    where bm.business_id = target_business_id
      and bm.user_id = auth.uid()
      and owner_team_active(b.owner_id)
      and member_has_seat(b.owner_id, auth.uid())
      and not business_is_locked(b.id)
  );
$$;

-- Existing feature callers already verify is_business_member in policy/route flows.
-- Apply that same authoritative guard directly (including assigned business and seat),
-- not merely a team grant at the owner-account level. Unknown/out-of-scope stays false.
create or replace function public.has_feature_access(target_business_id text,feature_key text)
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
  select public.is_business_member(target_business_id) and exists (
    select 1 from public.team_members tm join public.businesses b on b.id=target_business_id
    where tm.invited_user_id=auth.uid() and tm.owner_id=b.owner_id
      and tm.allowed_features @> to_jsonb(feature_key::text)
  );
$$;

-- Delegated team management must respect the same seat ranking as team access.
-- A downgraded/over-limit delegate otherwise retained write authority on team_members.
create or replace function public.can_manage_team(target_owner_id uuid)
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
  select auth.uid()=target_owner_id or (
    public.owner_team_active(target_owner_id)
    and public.member_has_seat(target_owner_id,auth.uid())
    and exists(select 1 from public.team_members tm
      where tm.invited_user_id=auth.uid() and tm.owner_id=target_owner_id
        and tm.allowed_features @> to_jsonb('team'::text))
  );
$$;

-- These functions back authenticated RLS or real app RPCs: keep authenticated and trusted
-- server execution, remove anonymous/public grant. The 0054–0073 privileged operational
-- RPCs already restrict EXECUTE to authenticated, validate tenant/feature on every call,
-- and are intentionally not changed here. Their remaining Advisor warnings are reviewed
-- necessary behavior, not permission to invoke them as an outsider.
revoke execute on function public.bump_presence(),public.business_is_locked(text),
  public.can_manage_team(uuid),public.has_feature_access(text,text),public.is_business_member(text),
  public.is_business_owner(text),public.member_sees_costs(text) from public,anon;
grant execute on function public.bump_presence(),public.business_is_locked(text),
  public.can_manage_team(uuid),public.has_feature_access(text,text),public.is_business_member(text),
  public.is_business_owner(text),public.member_sees_costs(text) to authenticated,service_role;
-- Complete 0037 locked-business read/delete-only semantics for the two sales mapping tables.
CREATE TRIGGER block_locked_business_write BEFORE INSERT OR UPDATE ON public.pos_column_mappings FOR EACH ROW EXECUTE FUNCTION public.block_locked_business_write();
CREATE TRIGGER block_locked_business_write BEFORE INSERT OR UPDATE ON public.dish_name_mappings FOR EACH ROW EXECUTE FUNCTION public.block_locked_business_write();
commit;
