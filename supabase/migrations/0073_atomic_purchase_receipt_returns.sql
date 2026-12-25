-- Confirmed supplier returns are immutable compensating operations. The receipt
-- stays unchanged. An attached purchase order is the canonical financial record;
-- standalone returns are read separately by Finance, never twice.
create table if not exists public.purchase_receipt_returns (
 id uuid primary key,
 receipt_id uuid not null references public.purchase_receipt_operations(id) on delete cascade,
 owner_id uuid not null references auth.users(id) on delete cascade,
 business_id text references public.businesses(id) on delete cascade,
 actor_id uuid not null,
 order_id text,
 currency text check (currency is null or currency ~ '^[A-Z]{3}$'),
 confirmed_at timestamptz not null default now(),
 stock_applied boolean not null,
 reason text not null check(reason in ('damaged','expired','wrong_item','excess','quality','other')),
 note text check(note is null or (length(note)<=500 and note !~ '[[:cntrl:]]')),
 lines jsonb not null check(jsonb_typeof(lines)='array' and jsonb_array_length(lines) between 1 and 2000),
 order_return jsonb,
 request_fingerprint text not null
);
create index if not exists purchase_receipt_returns_scope_time on public.purchase_receipt_returns(owner_id,business_id,confirmed_at);
create index if not exists purchase_receipt_returns_receipt on public.purchase_receipt_returns(receipt_id);
alter table public.purchase_receipt_returns enable row level security;
revoke all on public.purchase_receipt_returns from public,anon,authenticated;
grant select(id,receipt_id,owner_id,business_id,actor_id,order_id,currency,confirmed_at,stock_applied,reason,note,lines) on public.purchase_receipt_returns to authenticated;
drop policy if exists purchase_receipt_returns_read on public.purchase_receipt_returns;
create policy purchase_receipt_returns_read on public.purchase_receipt_returns for select to authenticated using(public.purchase_receipt_can_read(owner_id,business_id));

create or replace function public.return_purchase_receipt(p_id uuid,p_receipt_id uuid,p_business text,p_epoch uuid,p_lines jsonb,p_reason text,p_note text default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
 actor uuid:=auth.uid(); owner uuid; tier text; owner_currency text; fp text; now_at timestamptz:=now();
 original public.purchase_receipt_operations%rowtype; previous public.purchase_receipt_returns%rowtype;
 po public.purchase_orders%rowtype; inv public.inventory_items%rowtype; ing public.ingredients%rowtype;
 l jsonb; source jsonb; returned jsonb:='[]'; order_lines jsonb:='[]'; order_ret jsonb;
 idx int; q numeric; prior numeric; iid text; unit text; cost numeric; tax_factor numeric:=1;
 stock_qty numeric; known_qty numeric; money numeric; new_stock numeric; minimum numeric; old_stock numeric;
 inv_data jsonb; pricing jsonb; weighted numeric; state text; changed int:=0;
begin
 if actor is null or p_id is null or p_receipt_id is null or p_epoch is null then raise exception 'receipt_forbidden' using errcode='42501';end if;
 if p_business is null then owner:=actor;
 else
  select b.owner_id into owner from public.businesses b where b.id=p_business;
  if owner is null or business_is_locked(p_business) or not(actor=owner or (is_business_member(p_business) and member_sees_costs(p_business) and (has_feature_access(p_business,'purchase_orders_manual') or has_feature_access(p_business,'purchase_orders_auto')))) then raise exception 'receipt_forbidden' using errcode='42501';end if;
 end if;
 select case when ap.plan_expires_at is null or ap.plan_expires_at>now() then ap.plan_slug else 'foodie' end into tier from public.account_plans ap where ap.account_id=owner;
 if coalesce(tier,'foodie') not in ('home-cook','chef-de-partie','sous-chef','chef-ejecutivo') then raise exception 'receipt_plan' using errcode='42501';end if;
 lock table public.workspace_pos_epochs in row exclusive mode;
 if p_epoch is distinct from public.pos_workspace_epoch(p_business) then raise exception 'receipt_workspace_changed' using errcode='42501';end if;
 if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 2000 or octet_length(p_lines::text)>1000000
 or p_reason is null or p_reason not in ('damaged','expired','wrong_item','excess','quality','other')
 or (p_note is not null and (length(p_note)>500 or p_note~'[[:cntrl:]]')) then raise exception 'receipt_return_invalid' using errcode='22023';end if;
 -- Same lock order as confirmation, then the original immutable receipt.
 perform pg_advisory_xact_lock(hashtextextended('purchase_receipt:'||owner::text,0));
 select * into original from public.purchase_receipt_operations where id=p_receipt_id and owner_id=owner and business_id is not distinct from p_business for update;
 if not found then raise exception 'receipt_forbidden' using errcode='42501';end if;
 if original.stock_applied and (tier not in ('chef-de-partie','sous-chef','chef-ejecutivo') or (p_business is not null and actor<>owner and not has_feature_access(p_business,'inventory'))) then raise exception 'receipt_inventory_permission' using errcode='42501';end if;
 fp:=encode(sha256(convert_to(jsonb_build_object('owner',owner,'actor',actor,'business',p_business,'epoch',p_epoch,'receipt',p_receipt_id,'lines',p_lines,'reason',p_reason,'note',p_note)::text,'UTF8')),'hex');
 select * into previous from public.purchase_receipt_returns where id=p_id;
 if found then
  if previous.owner_id<>owner or previous.actor_id<>actor or previous.business_id is distinct from p_business or previous.receipt_id<>p_receipt_id or previous.request_fingerprint<>fp then raise exception 'receipt_conflict' using errcode='23505';end if;
  return jsonb_build_object('id',p_id,'confirmedAt',previous.confirmed_at,'stockApplied',previous.stock_applied,'replayed',true);
 end if;
 if original.order_id is not null then
  select * into po from public.purchase_orders where id=original.order_id and owner_id=owner and business_id is not distinct from p_business for update;
  if not found or po.data->>'receiptOperationId' is distinct from p_receipt_id::text or po.data->>'status' is distinct from 'received' then raise exception 'receipt_order_changed' using errcode='40001';end if;
  if coalesce((po.data->>'subtotal')::numeric,0)>0 and coalesce((po.data->>'tax')::numeric,0)>0 then
    tax_factor:=1+(po.data->>'tax')::numeric/(po.data->>'subtotal')::numeric*coalesce((po.data->>'taxToCost')::numeric,1);
  end if;
 end if;
 for l in select value from jsonb_array_elements(p_lines) loop
  if jsonb_typeof(l) is distinct from 'object' or (l-array['lineIndex','quantity']::text[])<>'{}'::jsonb
  or jsonb_typeof(l->'lineIndex') is distinct from 'number' or (l->>'lineIndex') !~ '^[0-9]+$'
  or (l->>'lineIndex')::numeric not between 0 and jsonb_array_length(original.lines)-1
  or jsonb_typeof(l->'quantity') is distinct from 'number' or (l->>'quantity')::numeric<=0 or (l->>'quantity')::numeric>1000000000
  then raise exception 'receipt_return_line_invalid' using errcode='22023';end if;
  idx:=(l->>'lineIndex')::int;q:=(l->>'quantity')::numeric;
  if exists(select 1 from jsonb_array_elements(returned) x where (x->>'lineIndex')::int=idx) then raise exception 'receipt_return_line_invalid' using errcode='22023';end if;
  source:=original.lines->idx;
  if original.order_id is not null then
   -- Includes historical returns in the canonical PO, never duplicates ledger entries.
   select coalesce(sum((x->>'quantity')::numeric),0) into prior
   from jsonb_array_elements(coalesce(po.data->'returns','[]'::jsonb)) r
   cross join lateral jsonb_array_elements(r->'lines') x where x->>'key'=source->>'orderLineKey';
  else
   select coalesce(sum((x->>'quantity')::numeric),0) into prior from public.purchase_receipt_returns r
   cross join lateral jsonb_array_elements(r.lines) x where r.receipt_id=p_receipt_id and (x->>'lineIndex')::int=idx;
  end if;
  if q+prior>(source->>'quantity')::numeric then raise exception 'receipt_return_exceeds_received' using errcode='22023';end if;
  cost:=(source->>'unitCost')::numeric;
  returned:=returned||jsonb_build_array(jsonb_build_object('lineIndex',idx,'ingredientId',source->>'ingredientId','unit',source->>'unit','quantity',q,'unitCost',cost,'landedUnitCost',case when original.order_id is not null then cost*tax_factor else cost*(1+coalesce((source->>'taxRate')::numeric,0)*coalesce(original.tax_to_cost,0)) end));
  if original.order_id is not null then
   order_lines:=order_lines||jsonb_build_array(jsonb_build_object('key',source->>'orderLineKey','quantity',q,'unitCost',coalesce(cost,0),'priceKnown',cost is not null));
  end if;
 end loop;
 select nullif(upper(pr.currency),'') into owner_currency from public.profiles pr where pr.id=owner;
 if original.stock_applied then
  for iid in select distinct value->>'ingredientId' from jsonb_array_elements(returned) order by 1 loop
   select * into ing from public.ingredients where id=iid and owner_id=owner and business_id is not distinct from p_business for update;
   if not found then raise exception 'receipt_stale_ingredient' using errcode='40001';end if;
   unit:=ing.data->>'unit';
   if exists(select 1 from jsonb_array_elements(returned) x where x->>'ingredientId'=iid and x->>'unit' is distinct from unit) then raise exception 'receipt_stale_ingredient' using errcode='40001';end if;
   select * into inv from public.inventory_items where id=iid and owner_id=owner and business_id is not distinct from p_business for update;
   if not found or inv.data->>'unit' is distinct from unit or inv.data->>'currentStock' is null then raise exception 'receipt_stock_unit_changed' using errcode='40001';end if;
   select sum((value->>'quantity')::numeric),coalesce(sum((value->>'quantity')::numeric) filter(where value->>'landedUnitCost' is not null),0),coalesce(sum((value->>'quantity')::numeric*(value->>'landedUnitCost')::numeric),0)
    into stock_qty,known_qty,money from jsonb_array_elements(returned) where value->>'ingredientId'=iid;
   old_stock:=(inv.data->>'currentStock')::numeric;
   if old_stock<stock_qty then raise exception 'receipt_return_insufficient_stock' using errcode='40001';end if;
   new_stock:=old_stock-stock_qty;minimum:=coalesce((inv.data->>'minStock')::numeric,0);
   state:=case when new_stock<=minimum then 'critical' when new_stock<=2*minimum then 'low' else 'normal' end;
   inv_data:=inv.data||jsonb_build_object('currentStock',new_stock,'status',state,'lastUpdated',now_at,'stockReceipts',(case when jsonb_typeof(inv.data->'stockReceipts')='array' then inv.data->'stockReceipts' else '[]'::jsonb end)||jsonb_build_array(jsonb_build_object('quantity',-stock_qty,'at',now_at,'kind','return')));
   update public.inventory_items set data=inv_data where id=iid and owner_id=owner and business_id is not distinct from p_business;
   changed:=changed+1;
   -- Keep existing valuation when a return's price or currency is unknown. A
   -- historical last invoice is still an observed purchase, not silently erased.
   pricing:=ing.data->'pricing';
   if stock_qty=known_qty and original.currency=owner_currency and jsonb_typeof(pricing)='object' and pricing->>'weightedAverageCost' is not null and new_stock>0 then
    weighted:=(old_stock*(pricing->>'weightedAverageCost')::numeric-money)/new_stock;
    if weighted>0 then
     pricing:=pricing||jsonb_build_object('weightedAverageCost',weighted,'weightedAverageQuantity',new_stock);
     update public.ingredients set data=jsonb_set(ing.data,'{pricing}',pricing),updated_at=now_at where id=iid and owner_id=owner and business_id is not distinct from p_business;
    end if;
   end if;
  end loop;
 end if;
 if original.order_id is not null then
  order_ret:=jsonb_strip_nulls(jsonb_build_object('id',p_id,'at',now_at,'reason',p_reason,'note',p_note,'lines',order_lines));
 end if;
 insert into public.purchase_receipt_returns(id,receipt_id,owner_id,business_id,actor_id,order_id,currency,confirmed_at,stock_applied,reason,note,lines,order_return,request_fingerprint)
 values(p_id,p_receipt_id,owner,p_business,actor,original.order_id,original.currency,now_at,original.stock_applied,p_reason,p_note,returned,order_ret,fp);
 if original.order_id is not null then
  update public.purchase_orders set data=po.data||jsonb_build_object('returns',coalesce(po.data->'returns','[]'::jsonb)||jsonb_build_array(order_ret))
  where id=original.order_id and owner_id=owner and business_id is not distinct from p_business;
 end if;
 insert into public.activity_log(business_id,user_id,user_name,module,action,entity_label,metadata,is_notification)
 select p_business,actor,coalesce(nullif(u.raw_user_meta_data->>'name',''),u.email,'User'),'ordenes_compra','returned',null,jsonb_build_object('receiptId',p_receipt_id,'returnId',p_id,'lineCount',jsonb_array_length(returned),'stockApplied',original.stock_applied),false from auth.users u where u.id=actor;
 return jsonb_build_object('id',p_id,'confirmedAt',now_at,'stockApplied',original.stock_applied,'replayed',false,'stockRows',changed);
end;$$;
revoke all on function public.return_purchase_receipt(uuid,uuid,text,uuid,jsonb,text,text) from public,anon;
grant execute on function public.return_purchase_receipt(uuid,uuid,text,uuid,jsonb,text,text) to authenticated;

-- Only the durable ledger may append a return to a confirmed scanned PO. The
-- old multi-write client must not erase or fabricate returns after confirmation.
create or replace function public.guard_atomic_receipt_returns() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare old_returns jsonb; new_returns jsonb; ret jsonb;
begin
 if auth.uid() is null or old.data->>'receiptOperationId' is null then return new;end if;
 old_returns:=coalesce(old.data->'returns','[]'::jsonb);new_returns:=coalesce(new.data->'returns','[]'::jsonb);
 if old_returns is not distinct from new_returns then return new;end if;
 if jsonb_typeof(old_returns) is distinct from 'array' or jsonb_typeof(new_returns) is distinct from 'array' or jsonb_array_length(new_returns)<>jsonb_array_length(old_returns)+1 then raise exception 'receipt_return_immutable' using errcode='40001';end if;
 ret:=new_returns->(jsonb_array_length(old_returns));
 if new_returns is distinct from old_returns||jsonb_build_array(ret) or not exists(select 1 from public.purchase_receipt_returns r where r.id::text=ret->>'id' and r.receipt_id::text=old.data->>'receiptOperationId' and r.order_id=old.id and r.owner_id=old.owner_id and r.business_id is not distinct from old.business_id and r.actor_id=auth.uid() and r.order_return=ret) then raise exception 'receipt_return_immutable' using errcode='40001';end if;
 return new;
end;$$;
revoke all on function public.guard_atomic_receipt_returns() from public,anon,authenticated;
drop trigger if exists guard_atomic_receipt_returns on public.purchase_orders;
create trigger guard_atomic_receipt_returns before update on public.purchase_orders for each row execute function public.guard_atomic_receipt_returns();

create or replace function public.workspace_recovery_tables() returns text[]
language sql immutable set search_path=public,pg_temp as $$
 select array['businesses','business_members','business_invites','ingredients','recipes','recipes_trash','inventory_items','inventory_snapshots','menus','purchase_orders','invoices','sales_imports','pos_column_mappings','dish_name_mappings','pos_data','products','inventory_count_sheets','live_service_cards','recipe_drafts','activity_log','barcode_providers','barcode_presentations','barcode_aliases','barcode_ingredient_providers','purchase_receipt_operations','purchase_receipt_returns']::text[];
$$;
create or replace function public.workspace_recovery_insert(p_account uuid,p_payload jsonb) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare t text; cur jsonb; expected jsonb:=p_payload;
begin
 foreach t in array array['barcode_providers','barcode_presentations','barcode_aliases','barcode_ingredient_providers','purchase_receipt_operations','purchase_receipt_returns'] loop
  if not (expected ? t) then expected:=expected||jsonb_build_object(t,'[]'::jsonb); end if;
 end loop;
 cur:=workspace_recovery_capture(p_account);
 if not workspace_recovery_empty(cur) or cur->'_team_guard' is distinct from expected->'_team_guard' then raise exception 'workspace_changed'; end if;
 foreach t in array workspace_recovery_tables() loop
  if jsonb_typeof(expected->t) is distinct from 'array' then raise exception 'restore_verification_failed'; end if;
  execute format('insert into public.%I overriding system value select * from jsonb_populate_recordset(null::public.%I,$1)',t,t) using expected->t;
 end loop;
 if workspace_recovery_capture(p_account) is distinct from expected then raise exception 'restore_verification_failed'; end if;
end $$;
revoke all on function public.workspace_recovery_tables(),public.workspace_recovery_insert(uuid,jsonb) from public,anon,authenticated,service_role;
