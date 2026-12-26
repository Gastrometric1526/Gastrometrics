-- 0077 — confirmed account-owner content wipe, support-only restore.
-- Run only after the canonical 0076 postflight passes. No backfill: historical points
-- without a proven request are not restorable through support; retain until ordinary purge.
-- No data writes on installation, and no WAF/runtime flag changes.
begin;
do $gm$ begin
 if to_regprocedure('public.guard_named_business_creation()') is null
 or to_regprocedure('public.admin_workspace_recovery_status(uuid,text)') is null
 or to_regprocedure('public.admin_workspace_restore_verified(uuid,uuid,text,text)') is null
 or to_regprocedure('public.workspace_wipe_verified(uuid)') is null
 or to_regprocedure('public.workspace_restore_verified(uuid,uuid)') is null
 or not exists(select 1 from pg_attribute where attrelid=to_regclass('public.workspace_recovery') and attname='restored_by_admin' and not attisdropped)
 then raise exception 'workspace_recovery_0076_required'; end if;
end $gm$;
alter table public.workspace_recovery add column settings_wipe_confirmed_at timestamptz;
alter table public.workspace_recovery add constraint workspace_recovery_settings_confirmation
 check (settings_wipe_confirmed_at is null or (settings_wipe_confirmed_at>=created_at and settings_wipe_confirmed_at<expires_at));

-- This is the only service RPC that can create a restorable point. The web route supplies
-- the account/email from a validated session, never a request-supplied target identity.
create function public.workspace_wipe_from_settings_verified(p_account uuid,p_confirm_email text)
returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare account_email text; requested_at timestamptz; point_id uuid;
begin
 select email into account_email from auth.users where id=p_account for share nowait;
 if not found or account_email is null or p_confirm_email is null or
 lower(btrim(p_confirm_email))<>lower(account_email) then raise exception 'account_confirmation_mismatch'; end if;
 select deletion_requested_at into requested_at from public.profiles where id=p_account for share nowait;
 if not found or requested_at is not null then raise exception 'account_pending_deletion'; end if;
 -- Legacy internal routine captures, dry-restores, deletes, verifies and rotates epoch atomically.
 point_id:=public.workspace_wipe_verified(p_account);
 update public.workspace_recovery set settings_wipe_confirmed_at=clock_timestamp()
  where id=point_id and account_id=p_account and restored_at is null
    and settings_wipe_confirmed_at is null and expires_at>clock_timestamp();
 if not found then raise exception 'settings_confirmation_missing'; end if;
 return point_id;
end; $$;

-- Minimal account-owner status for Settings; never expose payload or recovery ID.
-- Legacy pending points still block another wipe, but no claim of recoverability is made.
create function public.workspace_settings_recovery_status(p_account uuid)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare snap public.workspace_recovery%rowtype; requested_at timestamptz;
begin
 select deletion_requested_at into requested_at from public.profiles where id=p_account;
 if not found or requested_at is not null then
  return jsonb_build_object('canWipe',false,'pending',false,'expiresAt',null);
 end if;
 select * into snap from public.workspace_recovery where account_id=p_account
   and restored_at is null and expires_at>statement_timestamp() order by created_at desc,id desc limit 1;
 if found then
  return jsonb_build_object('canWipe',false,'pending',true,'expiresAt',
     case when snap.settings_wipe_confirmed_at is not null then snap.expires_at else null end);
 end if;
 return jsonb_build_object('canWipe',true,'pending',false,'expiresAt',null);
end; $$;

create or replace function public.admin_workspace_recovery_status(p_account uuid, p_actor_email text)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare snap public.workspace_recovery%rowtype;
        checked_at timestamptz:=statement_timestamp(); requested_at timestamptz;
        current_workspace jsonb; known oid[]; state text; point jsonb;
begin
 if not exists(select 1 from public.admin_members where email=lower(p_actor_email) and role='owner' and status='active') then
  raise exception 'admin_owner_required' using errcode='42501';
 end if;
 if not exists(select 1 from auth.users where id=p_account) then
  raise exception 'account_required';
 end if;
 select deletion_requested_at into requested_at from public.profiles where id=p_account;
 if not found then raise exception 'profile_required'; end if;
 -- Never report an older incompatible schema as restorable.
 select array_agg(to_regclass('public.'||x)::oid) into known from unnest(workspace_recovery_tables()) x;
 if known is null or array_position(known,null::oid) is not null or
    exists(select 1 from pg_constraint c where c.contype='f' and c.confrelid=any(known) and not c.conrelid=any(known)) then
  raise exception 'unknown_workspace_dependency';
 end if;
 select * into snap from public.workspace_recovery where account_id=p_account and settings_wipe_confirmed_at is not null
   order by created_at desc,id desc limit 1;
 if not found then
  -- Pruned points are intentionally no longer distinguishable from points never created.
  state:='none'; point:=null;
 else
  if snap.restored_at is not null then state:='restored';
  elsif snap.expires_at<=checked_at then state:='expired';
  elsif requested_at is not null then state:='conflict';
  else
   current_workspace:=workspace_recovery_capture(p_account);
   -- Match the actual restore guard; status is advisory, mutation reacquires real locks.
   if workspace_recovery_empty(snap.payload) or
      not workspace_recovery_empty(current_workspace) or
      current_workspace->'_team_guard' is distinct from snap.payload->'_team_guard' then
    state:='conflict';
   else state:='available';
   end if;
  end if;
  point:=jsonb_build_object('id',snap.id,'createdAt',snap.created_at,'expiresAt',snap.expires_at,
    'restoredAt',snap.restored_at,'restoredByAdmin',snap.restored_by_admin,
    'settingsWipeConfirmedAt',snap.settings_wipe_confirmed_at);
 end if;
 return jsonb_build_object('accountId',p_account,'serverNow',checked_at,'state',state,'point',point,
   'accountDeletion',case when requested_at is null then null else
    jsonb_build_object('requestedAt',requested_at,'purgeAt',requested_at+interval '720 hours') end);
end; $$;

create or replace function public.admin_workspace_restore_verified(p_account uuid,p_recovery uuid,p_actor_email text,p_confirm_email text)
returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
declare account_email text; requested_at timestamptz; restored boolean;
begin
 -- A role change / account deletion / email change cannot race this approval.
 perform 1 from public.admin_members where email=lower(p_actor_email) and role='owner' and status='active' for share nowait;
 if not found then raise exception 'admin_owner_required' using errcode='42501'; end if;
 select email into account_email from auth.users where id=p_account for share nowait;
 if not found or account_email is null or p_confirm_email is null or
    lower(btrim(p_confirm_email))<>lower(account_email) then
  raise exception 'account_confirmation_mismatch';
 end if;
 select deletion_requested_at into requested_at from public.profiles where id=p_account for share nowait;
 if not found or requested_at is not null then raise exception 'account_pending_deletion'; end if;
 -- The existing routine is authoritative: scopes the point to this account and refuses
 -- expiry, replay, unknown FKs, concurrent writes, non-empty workspace and team changes.
 -- Take the same NOWAIT table locks first; check wall-clock time immediately before
 -- calling the existing transaction (now() alone is fixed at transaction start).
 perform workspace_recovery_lock();
 perform 1 from public.workspace_recovery where id=p_recovery and account_id=p_account
   and settings_wipe_confirmed_at is not null and restored_at is null and expires_at>clock_timestamp() for update nowait;
 if not found then raise exception 'recovery_unavailable'; end if;
 restored:=workspace_restore_verified(p_account,p_recovery);
 if restored is distinct from true then raise exception 'restore_not_verified'; end if;
 -- Atomic audit on the same recovery row, retained only until its existing 14-day purge.
 update public.workspace_recovery set restored_by_admin=lower(p_actor_email)
   where id=p_recovery and account_id=p_account and restored_at is not null;
 if not found then raise exception 'restore_audit_missing'; end if;
 return true;
end; $$;

revoke all on function public.admin_workspace_recovery_status(uuid,text),
 public.admin_workspace_restore_verified(uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.admin_workspace_recovery_status(uuid,text),
 public.admin_workspace_restore_verified(uuid,uuid,text,text) to service_role;

-- Keep lower-level wipe/restore only callable inside trusted definer wrappers.
revoke all on function public.workspace_wipe_verified(uuid),public.workspace_restore_verified(uuid,uuid)
 from public,anon,authenticated,service_role;
revoke all on function public.workspace_wipe_from_settings_verified(uuid,text),public.workspace_settings_recovery_status(uuid)
 from public,anon,authenticated,service_role;
grant execute on function public.workspace_wipe_from_settings_verified(uuid,text),public.workspace_settings_recovery_status(uuid) to service_role;
commit;
