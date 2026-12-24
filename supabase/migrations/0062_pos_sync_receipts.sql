-- Durable receipt of a scoped POS outbox write. No customer data or order payload.
-- The write and receipt share the same transaction. Existing POS RLS and guard
-- triggers remain in force; any rejected write rolls the receipt back. A duplicate
-- attempt ID aborts the write. The input-only attempt ID is cleared before storage.
alter table public.pos_data add column if not exists sync_attempt_id uuid;
create table if not exists public.pos_sync_receipts (
  actor_id uuid not null references auth.users(id) on delete cascade,
  attempt_id uuid not null,
  business_id text references public.businesses(id) on delete cascade,
  order_id text not null,
  revision integer not null check (revision>0),
  created_at timestamptz not null default now(),
  primary key(actor_id,attempt_id)
);
alter table public.pos_sync_receipts enable row level security;
revoke all on public.pos_sync_receipts from public,anon,authenticated;
grant select on public.pos_sync_receipts to authenticated;
create policy pos_sync_receipts_own_read on public.pos_sync_receipts for select to authenticated
using (actor_id=auth.uid() and (business_id is null or is_business_owner(business_id) or
  (is_business_member(business_id) and (pos_member_has_part(business_id,'pos.orders') or pos_member_has_part(business_id,'pos.charge') or pos_member_has_part(business_id,'pos.kitchen')))));
create or replace function public.record_pos_sync_receipt()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if new.sync_attempt_id is null then return new; end if;
  if auth.uid() is null then new.sync_attempt_id:=null; return new; end if;
  if new.kind <> 'order' or new.data->>'rev' is null then
    raise exception 'invalid_pos_sync_receipt' using errcode='42501';
  end if;
  insert into public.pos_sync_receipts(actor_id,attempt_id,business_id,order_id,revision)
  values(auth.uid(),new.sync_attempt_id,new.business_id,new.id,(new.data->>'rev')::integer);
  new.sync_attempt_id:=null;
  return new;
end;
$$;
revoke all on function public.record_pos_sync_receipt() from public,anon,authenticated;
create trigger pos_sync_receipt_insert before insert on public.pos_data
for each row execute function public.record_pos_sync_receipt();
create trigger pos_sync_receipt_update before update of sync_attempt_id on public.pos_data
for each row execute function public.record_pos_sync_receipt();
