-- No data copied or deleted on installation. Service-only transactional recovery.
create table if not exists public.workspace_recovery (
 id uuid primary key default gen_random_uuid(), account_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(), expires_at timestamptz not null default now()+interval '14 days',
 restored_at timestamptz, payload jsonb not null
);
alter table public.workspace_recovery enable row level security;
revoke all on public.workspace_recovery from public,anon,authenticated,service_role;
create or replace function public.workspace_recovery_tables() returns text[]
language sql immutable set search_path=public,pg_temp as $$
 select array['businesses','business_members','business_invites','ingredients','recipes','recipes_trash','inventory_items','inventory_snapshots','menus','purchase_orders','invoices','sales_imports','pos_column_mappings','dish_name_mappings','pos_data','products','activity_log']::text[];
$$;
create or replace function public.workspace_recovery_lock() returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare t text; known oid[];
begin
 foreach t in array workspace_recovery_tables() loop
  execute format('lock table public.%I in share row exclusive mode nowait',t);
 end loop;
 lock table public.team_members in share row exclusive mode nowait;
 lock table public.workspace_recovery in share row exclusive mode nowait;
 select array_agg(to_regclass('public.'||x)::oid) into known from unnest(workspace_recovery_tables()) x;
 if exists(select 1 from pg_constraint c where c.contype='f' and c.confrelid=any(known) and not c.conrelid=any(known))
 then raise exception 'unknown_workspace_dependency'; end if;
end; $$;
create or replace function public.workspace_recovery_capture(p_account uuid) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare t text; rows jsonb; out jsonb:='{}'; condition text;
begin
 foreach t in array workspace_recovery_tables() loop
  condition := case when t='businesses' then 'r.owner_id=$1'
   when t in ('business_members','business_invites','activity_log') then 'r.business_id in (select id from public.businesses where owner_id=$1)'
   else '(r.business_id is null and r.owner_id=$1) or r.business_id in (select id from public.businesses where owner_id=$1)' end;
  execute format('select coalesce(jsonb_agg(to_jsonb(r) order by to_jsonb(r)::text),''[]''::jsonb) from public.%I r where %s', t,condition) into rows using p_account;
  out:=out||jsonb_build_object(t,rows);
 end loop;
 select coalesce(jsonb_agg(to_jsonb(tm) order by to_jsonb(tm)::text),'[]'::jsonb) into rows from public.team_members tm where tm.owner_id=p_account;
 return out||jsonb_build_object('_team_guard',rows);
end; $$;
create or replace function public.workspace_recovery_empty(p_payload jsonb) returns boolean
language sql stable set search_path=public,pg_temp as $$
 select not exists(select 1 from jsonb_each(p_payload-'_team_guard') where value<>'[]'::jsonb);
$$;
create or replace function public.workspace_recovery_delete(p_account uuid) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare t text;
begin
 delete from public.businesses where owner_id=p_account;
 foreach t in array workspace_recovery_tables() loop
  if t not in ('businesses','business_members','business_invites','activity_log') then
   execute format('delete from public.%I where owner_id=$1 and business_id is null',t) using p_account;
  end if;
 end loop;
end; $$;
create or replace function public.workspace_recovery_insert(p_account uuid,p_payload jsonb) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare t text; cur jsonb;
begin
 cur:=workspace_recovery_capture(p_account);
 if not workspace_recovery_empty(cur) or cur->'_team_guard' is distinct from p_payload->'_team_guard' then raise exception 'workspace_changed'; end if;
 foreach t in array workspace_recovery_tables() loop
  execute format('insert into public.%I overriding system value select * from jsonb_populate_recordset(null::public.%I,$1)',t,t) using p_payload->t;
 end loop;
 if workspace_recovery_capture(p_account) is distinct from p_payload then raise exception 'restore_verification_failed'; end if;
end; $$;
create or replace function public.workspace_wipe_verified(p_account uuid) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare payload jsonb; recovery uuid; total_bytes bigint;
begin
 if p_account is null or not exists(select 1 from auth.users where id=p_account) then raise exception 'account_required'; end if;
 perform workspace_recovery_lock();
 payload:=workspace_recovery_capture(p_account);
 if workspace_recovery_empty(payload) then raise exception 'workspace_empty'; end if;
 if octet_length(payload::text)>4000000 then raise exception 'recovery_too_large'; end if;
 select coalesce(sum(octet_length(r.payload::text)),0) into total_bytes from public.workspace_recovery r;
 if total_bytes+octet_length(payload::text)>24000000 then raise exception 'recovery_capacity'; end if;
 if exists(select 1 from public.workspace_recovery r where r.account_id=p_account and r.restored_at is null and r.expires_at>now()) then raise exception 'recovery_already_exists'; end if;
 insert into public.workspace_recovery(account_id,payload) values(p_account,payload) returning id into recovery;
 -- A dry round-trip must pass before any destructive transaction can commit.
 begin
  perform workspace_recovery_delete(p_account);
  perform workspace_recovery_insert(p_account,payload);
  raise exception using errcode='ZX001',message='verified_roundtrip';
 exception when sqlstate 'ZX001' then null;
 end;
 perform workspace_recovery_delete(p_account);
 if not workspace_recovery_empty(workspace_recovery_capture(p_account)) then raise exception 'delete_verification_failed'; end if;
 return recovery;
end; $$;
create or replace function public.workspace_restore_verified(p_account uuid,p_recovery uuid) returns boolean
language plpgsql security definer set search_path=public,pg_temp as $$
declare snap public.workspace_recovery%rowtype;
begin
 perform workspace_recovery_lock();
 select * into snap from public.workspace_recovery where id=p_recovery and account_id=p_account and restored_at is null and expires_at>now() for update;
 if not found then raise exception 'recovery_unavailable'; end if;
 perform workspace_recovery_insert(p_account,snap.payload);
 update public.workspace_recovery set restored_at=now(),payload='{}'::jsonb where id=p_recovery;
 return true;
end; $$;
create or replace function public.workspace_recovery_status(p_account uuid) returns jsonb
language sql stable security definer set search_path=public,pg_temp as $$
 select coalesce((select jsonb_build_object('id',id,'expiresAt',expires_at) from public.workspace_recovery where account_id=p_account and restored_at is null and expires_at>now() order by created_at desc limit 1),'null'::jsonb);
$$;
create or replace function public.workspace_recovery_prune() returns integer
language plpgsql security definer set search_path=public,pg_temp as $$
declare n integer;
begin
 delete from public.workspace_recovery where expires_at<=now();
 get diagnostics n=row_count;
 return n;
end; $$;
revoke all on function public.workspace_recovery_tables(),public.workspace_recovery_lock(),public.workspace_recovery_capture(uuid),public.workspace_recovery_empty(jsonb),public.workspace_recovery_delete(uuid),public.workspace_recovery_insert(uuid,jsonb),public.workspace_wipe_verified(uuid),public.workspace_restore_verified(uuid,uuid),public.workspace_recovery_status(uuid),public.workspace_recovery_prune() from public,anon,authenticated,service_role;
grant execute on function public.workspace_wipe_verified(uuid),public.workspace_restore_verified(uuid,uuid),public.workspace_recovery_status(uuid),public.workspace_recovery_prune() to service_role;
