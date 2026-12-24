-- Prepared atomic account-content deletion (includes main POS). Execution disabled
-- until the complete backup/restore contract is verified; the self-service API is paused.
create or replace function public.wipe_account_content(p_account uuid)
returns void language plpgsql security definer set search_path = public, pg_temp
as $$
declare t text;
begin
  if p_account is null then raise exception 'account_required'; end if;
  delete from public.businesses where owner_id = p_account;
  foreach t in array array['ingredients','recipes','recipes_trash','inventory_items',
    'inventory_snapshots','menus','purchase_orders','sales_imports','pos_column_mappings',
    'dish_name_mappings','invoices','products','pos_data'] loop
    execute format('delete from public.%I where owner_id = $1 and business_id is null', t) using p_account;
  end loop;
end;
$$;
-- No client or service-role execution until a future reviewed migration explicitly enables it.
revoke all on function public.wipe_account_content(uuid) from public, anon, authenticated, service_role;

-- Respect explicit granular parts and preserve defaults for older invitations.
create or replace function public.pos_member_has_part(b text, p text)
returns boolean language sql stable security definer set search_path = public, pg_temp
as $$
  select is_business_member(b) and has_feature_access(b,'pos') and
    (has_feature_access(b,p) or (not has_feature_access(b,'parts_v1') and
      (p in ('pos.orders','pos.charge','pos.kitchen','pos.floor_day','pos.void','pos.discount','pos.receipts')
       or (p in ('pos.settings','pos.schedule') and has_feature_access(b,'team')))));
$$;

create or replace function public.pos_member_read_scope(b text, i text, k text)
returns boolean language sql stable security definer set search_path = public, pg_temp
as $$
  select is_business_member(b) and case
    when k = 'config' and i = b || '::staff' then member_sees_costs(b) or pos_member_has_part(b,'pos.schedule')
    when k = 'config' and i in (b || '::mep', b || '::stations') then true
    when k = 'config' and (starts_with(i,b || '::booking::') or starts_with(i,b || '::customer::'))
      then pos_member_has_part(b,'pos.orders') or pos_member_has_part(b,'pos.charge')
    when (k = 'config' and i = b || '::config') or (k = 'floor' and i = b || '::floor') or
        (k = 'order' and position('::' in i)=0) then has_feature_access(b,'pos')
    else false end;
$$;

create or replace function public.pos_member_write_scope(b text,i text,k text, op text, d jsonb)
returns boolean language sql stable security definer set search_path = public, pg_temp
as $$
  select is_business_member(b) and case
    when k = 'config' and i = b || '::mep' then op <> 'delete' and has_feature_access(b,'mep')
    when k = 'config' and i = b || '::staff' then pos_member_has_part(b,'pos.schedule')
    when k = 'config' and i = b || '::stations' then pos_member_has_part(b,'pos.settings')
    when k = 'config' and i = b || '::config' then pos_member_has_part(b,'pos.settings') or (op <> 'delete' and pos_member_has_part(b,'pos.orders'))
    when k = 'floor' and i = b || '::floor' then pos_member_has_part(b,'pos.settings') or (op <> 'delete' and pos_member_has_part(b,'pos.floor_day'))
    when k = 'config' and starts_with(i,b || '::customer::') then pos_member_has_part(b,'pos.orders')
    when k = 'config' and starts_with(i,b || '::booking::') then
      case when op = 'insert' then pos_member_has_part(b,'pos.orders')
      when op = 'delete' then pos_member_has_part(b,'pos.void') and d->>'status' = 'cancelled'
      else pos_member_has_part(b,'pos.orders') or pos_member_has_part(b,'pos.charge') end
    when k = 'order' and position('::' in i)=0 then
      case when op = 'insert' then pos_member_has_part(b,'pos.orders')
      when op = 'delete' then (pos_member_has_part(b,'pos.orders') or pos_member_has_part(b,'pos.charge')) and
        (d->>'paidAt' is not null or coalesce(d->'items','[]'::jsonb)='[]'::jsonb or pos_member_has_part(b,'pos.charge'))
      else pos_member_has_part(b,'pos.orders') or pos_member_has_part(b,'pos.charge') or pos_member_has_part(b,'pos.kitchen') end
    else false end;
$$;
revoke all on function public.pos_member_has_part(text,text),public.pos_member_read_scope(text,text,text),public.pos_member_write_scope(text,text,text,text,jsonb) from public,anon;
grant execute on function public.pos_member_has_part(text,text),public.pos_member_read_scope(text,text,text),public.pos_member_write_scope(text,text,text,text,jsonb) to authenticated;
drop policy if exists pos_data_member_select on public.pos_data;
drop policy if exists pos_data_member_write on public.pos_data;
drop policy if exists pos_data_member_update on public.pos_data;
drop policy if exists pos_data_member_delete on public.pos_data;
drop policy if exists pos_data_mep_insert on public.pos_data;
drop policy if exists pos_data_mep_update on public.pos_data;
create policy pos_data_member_select on public.pos_data for select to authenticated using (pos_member_read_scope(business_id,id,kind));
create policy pos_data_member_write on public.pos_data for insert to authenticated with check (pos_member_write_scope(business_id,id,kind,'insert',data));
create policy pos_data_member_update on public.pos_data for update to authenticated using (pos_member_write_scope(business_id,id,kind,'update',data)) with check (pos_member_write_scope(business_id,id,kind,'update',data));
create policy pos_data_member_delete on public.pos_data for delete to authenticated using (pos_member_write_scope(business_id,id,kind,'delete',data));

drop policy if exists invoices_member_select on public.invoices;
create policy invoices_member_select on public.invoices for select to authenticated
using (is_business_member(business_id) and has_feature_access(business_id,'invoices'));

-- A kitchen-only user may mark lines ready but cannot change orders, prices or payments.
create or replace function public.guard_pos_member_mutation()
returns trigger language plpgsql security definer set search_path = public, pg_temp
as $$
declare b text := new.business_id; a jsonb; z jsonb; n integer;
begin
  if auth.uid() is not null and tg_op='UPDATE' and old.owner_id is distinct from auth.uid() and (new.id <> old.id or new.kind <> old.kind or new.business_id is distinct from old.business_id or new.owner_id is distinct from old.owner_id) then
    raise exception 'protected_pos_row' using errcode='42501';
  end if;
  if auth.uid() is null or b is null or exists(select 1 from public.businesses where id=b and owner_id=auth.uid()) then return new; end if;
  if new.kind='order' and not pos_member_has_part(b,'pos.orders') and not pos_member_has_part(b,'pos.charge') then
    if tg_op <> 'UPDATE' or (new.data - array['items','rev','updatedAt']) is distinct from (old.data - array['items','rev','updatedAt'])
      or jsonb_typeof(new.data->'items') is distinct from 'array' or jsonb_array_length(new.data->'items') <> jsonb_array_length(old.data->'items') then
      raise exception 'protected_order' using errcode='42501';
    end if;
    for n in 0..jsonb_array_length(new.data->'items')-1 loop
      a := old.data->'items'->n; z := new.data->'items'->n;
      if (a-array['status','readyAt']) is distinct from (z-array['status','readyAt']) or
        (a->>'status' is distinct from z->>'status' and not (a->>'status' in ('sent','ready') and z->>'status' in ('sent','ready'))) then
        raise exception 'protected_order_item' using errcode='42501';
      end if;
    end loop;
  end if;
  if new.kind='order' and not pos_member_has_part(b,'pos.void') then
    if tg_op='INSERT' and coalesce(new.data->'voids','[]') <> '[]' then
      raise exception 'protected_order_voids' using errcode='42501';
    elsif tg_op='UPDATE' and coalesce(new.data->'voids','[]') is distinct from coalesce(old.data->'voids','[]') and
      not (pos_member_has_part(b,'pos.charge') and coalesce(new.data->'voids','[]')='[]') then
      raise exception 'protected_order_voids' using errcode='42501';
    end if;
  end if;
  if new.kind='config' and new.id=b||'::config' and not pos_member_has_part(b,'pos.settings') then
    if tg_op='UPDATE' and (new.data-array['favorites','soldOut','updatedAt']) is distinct from (old.data-array['favorites','soldOut','updatedAt']) then
      raise exception 'protected_pos_config' using errcode='42501';
    elsif tg_op='INSERT' and not exists(select 1 from public.pos_data where id=new.id) and (new.data-array['favorites','soldOut','updatedAt','extras','hidden']) <> '{}'::jsonb then
      raise exception 'protected_pos_config' using errcode='42501';
    elsif tg_op='INSERT' and not exists(select 1 from public.pos_data where id=new.id) and (coalesce(new.data->'extras','[]') <> '[]' or coalesce(new.data->'hidden','[]') <> '[]') then
      raise exception 'protected_pos_config' using errcode='42501';
    end if;
  end if;
  if new.kind='floor' and not pos_member_has_part(b,'pos.settings') and tg_op='UPDATE' then
    if new.data->'resetDaily' is distinct from old.data->'resetDaily' or
      (new.data->'base' is distinct from old.data->'base' and not coalesce(
       (old.data->'base' is null and new.data->'base'->'areas' = old.data->'areas' and new.data->'base'->'tables' = old.data->'tables'),false)) then
      raise exception 'protected_floor_base' using errcode='42501';
    end if;
  end if;
  if new.kind='config' and starts_with(new.id,b||'::booking::') then
    if tg_op='UPDATE' and pos_member_has_part(b,'pos.kitchen') and
       (new.data-array['status','rev','updatedAt']) = (old.data-array['status','rev','updatedAt']) and
       old.data->>'status'='preparing' and new.data->>'status'='ready' then return new; end if;
    if not pos_member_has_part(b,'pos.charge') then
      if (tg_op='INSERT' and (coalesce(new.data->'payments','[]') <> '[]' or new.data ? 'sale')) or
         (tg_op='UPDATE' and (new.data->'payments' is distinct from old.data->'payments' or new.data->'sale' is distinct from old.data->'sale')) then
        raise exception 'protected_booking_payment' using errcode='42501';
      end if;
    end if;
    if not pos_member_has_part(b,'pos.discount') and
       ((tg_op='INSERT' and coalesce(new.data->'discount','0') <> '0') or (tg_op='UPDATE' and new.data->'discount' is distinct from old.data->'discount')) then
      raise exception 'protected_booking_discount' using errcode='42501';
    end if;
    if not pos_member_has_part(b,'pos.void') and
       (new.data->>'status'='cancelled' and (tg_op='INSERT' or (old.data->>'status' is distinct from 'cancelled' and not (old.data->>'status'='quote' and pos_member_has_part(b,'pos.orders'))))) then
      raise exception 'protected_booking_cancellation' using errcode='42501';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists guard_pos_member_mutation on public.pos_data;
create trigger guard_pos_member_mutation before insert or update on public.pos_data for each row execute function public.guard_pos_member_mutation();

-- Kitchen / MEP / purchasing see only preparation fields. Restore the booking label to users
-- who already have full booking read access; contact details and billing stay redacted.
create or replace function public.pos_bookings_for_production(p_business text)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp
as $$
declare prefix text; result jsonb;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode='42501'; end if;
  if p_business is null then prefix := 'main:'||auth.uid()::text||'::booking::';
  else
    if not exists(select 1 from public.businesses where id=p_business and owner_id=auth.uid()) and
      not (is_business_member(p_business) and (has_feature_access(p_business,'mep') or has_feature_access(p_business,'purchase_orders_auto') or pos_member_has_part(p_business,'pos.kitchen') or pos_member_has_part(p_business,'pos.orders') or pos_member_has_part(p_business,'pos.charge'))) then
      raise exception 'not_authorized' using errcode='42501';
    end if;
    prefix := p_business || '::booking::';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',substr(r.id,length(prefix)+1),'number',r.data->'number','kind',r.data->'kind',
    'status',r.data->'status','customerId',null,'customer',jsonb_build_object('name',case
      when p_business is null or is_business_owner(p_business) or pos_member_read_scope(p_business,r.id,r.kind)
        then coalesce(r.data->'customer'->>'name','') else '' end,'phone','','email','','taxId',''),
    'address',null,'dueDate',r.data->'dueDate','dueTime',r.data->'dueTime','channel',r.data->'channel',
    'guests',r.data->'guests','items',coalesce((select jsonb_agg(jsonb_build_object('id',x->'id','sourceType',x->'sourceType','refId',x->'refId','name',x->'name','quantity',x->'quantity','unitPrice',0,'note',x->'note','perGuest',x->'perGuest')) from jsonb_array_elements(r.data->'items') x),'[]'::jsonb),
    'discount',0,'payments','[]'::jsonb,'notes','', 'createdAt',r.data->'createdAt','updatedAt',r.data->'updatedAt','rev',r.data->'rev'
  ) order by r.id),'[]'::jsonb) into result
  from public.pos_data r
  where r.business_id is not distinct from p_business and (p_business is not null or r.owner_id=auth.uid())
    and r.kind='config' and starts_with(r.id,prefix) and r.data->>'status' in ('confirmed','preparing')
    and (r.data->'sale' is null or r.data->'sale'='null'::jsonb);
  return result;
end;
$$;
create or replace function public.pos_mark_booking_ready(p_business text,p_booking_id text)
returns boolean language plpgsql security definer set search_path=public,pg_temp
as $$
declare prefix text; changed integer;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode='42501'; end if;
  if p_business is null then prefix := 'main:'||auth.uid()::text||'::booking::';
  else
    if not exists(select 1 from public.businesses where id=p_business and owner_id=auth.uid()) and not pos_member_has_part(p_business,'pos.kitchen') then
      raise exception 'not_authorized' using errcode='42501';
    end if;
    prefix := p_business||'::booking::';
  end if;
  update public.pos_data set data=data||jsonb_build_object('status','ready','rev',coalesce((data->>'rev')::integer,0)+1,'updatedAt',now()),updated_at=now()
    where id=prefix||p_booking_id and business_id is not distinct from p_business and (p_business is not null or owner_id=auth.uid())
    and kind='config' and data->>'status'='preparing' and (data->'sale' is null or data->'sale'='null'::jsonb);
  get diagnostics changed = row_count;
  return changed=1;
end;
$$;
revoke all on function public.pos_bookings_for_production(text),public.pos_mark_booking_ready(text,text) from public,anon;
grant execute on function public.pos_bookings_for_production(text),public.pos_mark_booking_ready(text,text) to authenticated;
