-- Immutable action claim and reconciliation ledger, service only. No charges or
-- financial history are changed by applying this migration.
create table if not exists public.refund_resolution_ledger (
 request_id uuid primary key,
 invoice_id text not null unique,
 payment_intent_id text,
 customer_id text not null,
 action text not null check(action in ('full','partial','credit')),
 amount_cents integer not null check(amount_cents>0),
 currency text not null,
 actor text not null,
 note text,
 created_at timestamptz not null default now(),
 confirmed_at timestamptz,
 external_id text unique
);
alter table public.refund_resolution_ledger enable row level security;
revoke all on public.refund_resolution_ledger from public,anon,authenticated,service_role;
create or replace function public.refund_claim_resolution(p_id uuid,p_action text,p_amount integer,p_customer text,p_actor text,p_note text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare r public.refund_requests%rowtype; l public.refund_resolution_ledger%rowtype;
begin
 select * into r from public.refund_requests where id=p_id for update;
 if not found or r.status<>'pending' or r.paid_at is null or r.first_payment is null or r.eligible is null or r.invoice_id is null or r.account_id is null or r.resolved_at is not null or r.resolved_by is not null or r.refunded_cents<>0 or r.credit_cents<>0 or r.stripe_refund_id is not null
 or p_amount is null or p_amount<=0 or p_amount>r.amount_cents or p_action not in ('full','partial','credit') or (p_action='full' and p_amount<>r.amount_cents) or (p_action<>'credit' and r.payment_intent_id is null) then raise exception 'refund_unverified'; end if;
 if not exists(select 1 from public.account_plans where account_id=r.account_id and stripe_customer_id=p_customer) then raise exception 'refund_customer_mismatch'; end if;
 select * into l from public.refund_resolution_ledger where request_id=p_id;
 if found then
  if l.action<>p_action or l.amount_cents<>p_amount or l.customer_id<>p_customer then raise exception 'refund_claim_conflict'; end if;
 else
  insert into public.refund_resolution_ledger(request_id,invoice_id,payment_intent_id,customer_id,action,amount_cents,currency,actor,note)
  values(p_id,r.invoice_id,r.payment_intent_id,p_customer,p_action,p_amount,r.currency,p_actor,p_note) returning * into l;
 end if;
 return to_jsonb(l);
end; $$;
create or replace function public.refund_finish_resolution(p_id uuid,p_external text,p_amount integer,p_currency text)
returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
declare l public.refund_resolution_ledger%rowtype; n integer;
begin
 perform 1 from public.refund_requests where id=p_id for update;
 select * into l from public.refund_resolution_ledger where request_id=p_id for update;
 if not found or p_external is null or p_amount is distinct from l.amount_cents or p_currency is distinct from l.currency then raise exception 'refund_reconciliation_mismatch'; end if;
 if l.confirmed_at is not null then return l.external_id=p_external; end if;
 update public.refund_resolution_ledger set external_id=p_external,confirmed_at=now() where request_id=p_id;
 update public.refund_requests set status=case l.action when 'full' then 'refunded_full' when 'partial' then 'refunded_partial' else 'credited' end,
 refunded_cents=case when l.action='credit' then 0 else l.amount_cents end,
 credit_cents=case when l.action='credit' then l.amount_cents else 0 end,
 stripe_refund_id=case when l.action='credit' then null else p_external end, resolved_by=l.actor,resolved_at=now(),note=l.note
 where id=p_id and status='pending' and refunded_cents=0 and credit_cents=0;
 get diagnostics n=row_count;
 if n<>1 then raise exception 'refund_changed'; end if;
 return true;
end; $$;
create or replace function public.refund_claim_status(p_id uuid) returns jsonb
language sql stable security definer set search_path=public,pg_temp as $$
 select to_jsonb(l) from public.refund_resolution_ledger l where request_id=p_id;
$$;
-- In-flight claim cannot be rejected or otherwise changed through the old route.
create or replace function public.refund_guard_claim() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if (to_jsonb(new)-'account_id') is distinct from (to_jsonb(old)-'account_id') and exists(select 1 from public.refund_resolution_ledger where request_id=old.id and confirmed_at is null) then
  raise exception 'refund_reconciliation_pending';
 end if;
 return new;
end; $$;
drop trigger if exists refund_guard_claim on public.refund_requests;
create trigger refund_guard_claim before update on public.refund_requests for each row execute function public.refund_guard_claim();
revoke all on function public.refund_claim_resolution(uuid,text,integer,text,text,text),public.refund_finish_resolution(uuid,text,integer,text),public.refund_claim_status(uuid),public.refund_guard_claim() from public,anon,authenticated,service_role;
grant execute on function public.refund_claim_resolution(uuid,text,integer,text,text,text),public.refund_finish_resolution(uuid,text,integer,text),public.refund_claim_status(uuid) to service_role;
