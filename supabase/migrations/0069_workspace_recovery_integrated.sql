-- Cross-workstream recovery contract: preserve receipt tombstones, include new operational
-- content and rotate a durable server epoch on wipe and restore. Migration is additive
-- except removing the business FK specifically so a receipt survives a workspace wipe.
create table if not exists public.workspace_pos_epochs (
 account_id uuid primary key references auth.users(id) on delete cascade,
 epoch uuid not null
);
alter table public.workspace_pos_epochs enable row level security;
revoke all on public.workspace_pos_epochs from public,anon,authenticated,service_role;

alter table public.pos_data add column if not exists sync_epoch uuid;
alter table public.pos_sync_receipts add column if not exists workspace_owner_id uuid;
update public.pos_sync_receipts r set workspace_owner_id=case when r.business_id is null then r.actor_id else (select b.owner_id from public.businesses b where b.id=r.business_id) end where r.workspace_owner_id is null;
alter table public.pos_sync_receipts alter column workspace_owner_id set not null;
do $$ begin
 if not exists(select 1 from pg_constraint where conrelid='public.pos_sync_receipts'::regclass and conname='pos_sync_receipts_workspace_owner_fkey') then
  alter table public.pos_sync_receipts add constraint pos_sync_receipts_workspace_owner_fkey foreign key(workspace_owner_id) references auth.users(id) on delete cascade;
 end if;
end; $$;
-- Keep receipt identity and its original tenant binding even when the business disappears.
alter table public.pos_sync_receipts drop constraint if exists pos_sync_receipts_business_id_fkey;
create or replace function public.pos_receipt_tenant_current(b text,o uuid) returns boolean
language sql stable security definer set search_path=public,pg_temp as $$
 select (is_business_owner(b) or is_business_member(b)) and exists(select 1 from public.businesses where id=b and owner_id=o);
$$;
revoke all on function public.pos_receipt_tenant_current(text,uuid) from public,anon;
grant execute on function public.pos_receipt_tenant_current(text,uuid) to authenticated;
drop policy if exists pos_sync_receipts_own_read on public.pos_sync_receipts;
create policy pos_sync_receipts_own_read on public.pos_sync_receipts for select to authenticated
using (actor_id=auth.uid() and (business_id is null and workspace_owner_id=auth.uid() or
 (pos_receipt_tenant_current(business_id,workspace_owner_id) and
 (is_business_owner(business_id) or (is_business_member(business_id) and (pos_member_has_part(business_id,'pos.orders') or pos_member_has_part(business_id,'pos.charge') or pos_member_has_part(business_id,'pos.kitchen')))))));

create or replace function public.pos_workspace_epoch(p_business text) returns uuid
language plpgsql stable security definer set search_path=public,pg_temp as $$
declare owner uuid; result uuid;
begin
 if auth.uid() is null then raise exception 'not_authenticated' using errcode='42501'; end if;
 if p_business is null then owner:=auth.uid();
 else
  if not (is_business_owner(p_business) or is_business_member(p_business)) then raise exception 'not_authorized' using errcode='42501'; end if;
  select owner_id into owner from public.businesses where id=p_business;
 end if;
 if owner is null then raise exception 'not_authorized' using errcode='42501'; end if;
 select epoch into result from public.workspace_pos_epochs where account_id=owner;
 return coalesce(result,'00000000-0000-0000-0000-000000000000'::uuid);
end; $$;
revoke all on function public.pos_workspace_epoch(text) from public,anon;
grant execute on function public.pos_workspace_epoch(text) to authenticated;

create or replace function public.record_pos_sync_receipt()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare owner uuid; expected uuid; initial uuid:='00000000-0000-0000-0000-000000000000';
begin
 if auth.uid() is null then new.sync_attempt_id:=null; new.sync_epoch:=null; return new; end if;
 if new.kind <> 'order' then
  if new.sync_attempt_id is not null or new.sync_epoch is not null then raise exception 'invalid_pos_sync_receipt' using errcode='42501'; end if;
  return new;
 end if;
 if new.business_id is null then owner:=auth.uid(); else select owner_id into owner from public.businesses where id=new.business_id; end if;
 if owner is null then raise exception 'invalid_pos_sync_scope' using errcode='42501'; end if;
 select epoch into expected from public.workspace_pos_epochs where account_id=owner;
 expected:=coalesce(expected,initial);
 if coalesce(new.sync_epoch,initial) is distinct from expected then raise exception 'pos_workspace_epoch_changed' using errcode='42501'; end if;
 if new.sync_attempt_id is not null then
  if new.data->>'rev' is null then raise exception 'invalid_pos_sync_receipt' using errcode='42501'; end if;
  insert into public.pos_sync_receipts(actor_id,attempt_id,business_id,workspace_owner_id,order_id,revision)
  values(auth.uid(),new.sync_attempt_id,new.business_id,owner,new.id,(new.data->>'rev')::integer);
 end if;
 new.sync_attempt_id:=null; new.sync_epoch:=null;
 return new;
end; $$;
revoke all on function public.record_pos_sync_receipt() from public,anon,authenticated;
-- All order update paths must see the epoch fence, not just attempts using the newer column.
drop trigger if exists pos_sync_receipt_update on public.pos_data;
create trigger pos_sync_receipt_update before update on public.pos_data for each row execute function public.record_pos_sync_receipt();

create or replace function public.workspace_recovery_tables() returns text[]
language sql immutable set search_path=public,pg_temp as $$
 select array['businesses','business_members','business_invites','ingredients','recipes','recipes_trash','inventory_items','inventory_snapshots','menus','purchase_orders','invoices','sales_imports','pos_column_mappings','dish_name_mappings','pos_data','products','inventory_count_sheets','live_service_cards','recipe_drafts','activity_log']::text[];
$$;
create or replace function public.workspace_recovery_lock() returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare t text; known oid[];
begin
 foreach t in array workspace_recovery_tables() loop
  execute format('lock table public.%I in share row exclusive mode nowait',t);
 end loop;
 lock table public.pos_sync_receipts in share row exclusive mode nowait;
 lock table public.workspace_pos_epochs in share row exclusive mode nowait;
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
   when t='recipe_drafts' then 'r.user_id=$1 and (r.business_key=''main'' or r.business_key in (select id from public.businesses where owner_id=$1))'
   when t in ('business_members','business_invites','activity_log') then 'r.business_id in (select id from public.businesses where owner_id=$1)'
   else '(r.business_id is null and r.owner_id=$1) or r.business_id in (select id from public.businesses where owner_id=$1)' end;
  execute format('select coalesce(jsonb_agg(to_jsonb(r) order by to_jsonb(r)::text),''[]''::jsonb) from public.%I r where %s', t,condition) into rows using p_account;
  out:=out||jsonb_build_object(t,rows);
 end loop;
 select coalesce(jsonb_agg(to_jsonb(tm) order by to_jsonb(tm)::text),'[]'::jsonb) into rows from public.team_members tm where tm.owner_id=p_account;
 return out||jsonb_build_object('_team_guard',rows);
end; $$;
create or replace function public.workspace_recovery_delete(p_account uuid) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare t text;
begin
 delete from public.recipe_drafts where user_id=p_account and (business_key='main' or business_key in(select id from public.businesses where owner_id=p_account));
 delete from public.businesses where owner_id=p_account;
 foreach t in array workspace_recovery_tables() loop
  if t not in ('businesses','business_members','business_invites','activity_log','recipe_drafts') then
   execute format('delete from public.%I where owner_id=$1 and business_id is null',t) using p_account;
  end if;
 end loop;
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
 insert into public.workspace_pos_epochs(account_id,epoch) values(p_account,gen_random_uuid()) on conflict(account_id) do update set epoch=excluded.epoch;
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
 insert into public.workspace_pos_epochs(account_id,epoch) values(p_account,gen_random_uuid()) on conflict(account_id) do update set epoch=excluded.epoch;
 return true;
end; $$;
