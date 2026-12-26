-- Additive, service-only metadata and atomic audit for the verified same-account workspace
-- recovery point. Installation copies/deletes no customer data and enables no runtime flag.
-- Keep the existing WAF and both runtime recovery gates closed until reviewed staging proof.
alter table public.workspace_recovery add column if not exists restored_by_admin text;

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
 select * into snap from public.workspace_recovery where account_id=p_account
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
    'restoredAt',snap.restored_at,'restoredByAdmin',snap.restored_by_admin);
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
   and restored_at is null and expires_at>clock_timestamp() for update nowait;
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
