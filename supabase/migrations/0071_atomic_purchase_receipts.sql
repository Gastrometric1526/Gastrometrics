-- A receipt is a confirmed commercial operation, not a scan or an uploaded photo.
-- No customer data is changed by installing this migration. All writes below are
-- guarded by current tenant, plan, exact IDs, explicit confirmation and a replay fence.
create table if not exists public.purchase_receipt_operations (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  business_id text references public.businesses(id) on delete cascade,
  actor_id uuid not null,
  order_id text,
  reference text check (reference is null or (length(reference)<=200 and reference !~ '[[:cntrl:]]')) ,
  currency text check (currency is null or currency ~ '^[A-Z]{3}$'),
  confirmed_at timestamptz not null default now(),
  stock_applied boolean not null,
  lines jsonb not null check (jsonb_typeof(lines)='array' and jsonb_array_length(lines) between 1 and 2000),
  request_fingerprint text not null,
  tax_to_cost numeric check (tax_to_cost is null or tax_to_cost between 0 and 1)
);
create unique index if not exists purchase_receipt_one_per_order on public.purchase_receipt_operations(owner_id,order_id) where order_id is not null;
create index if not exists purchase_receipt_scope_time on public.purchase_receipt_operations(owner_id,business_id,confirmed_at desc);
alter table public.purchase_receipt_operations enable row level security;
revoke all on public.purchase_receipt_operations from public,anon,authenticated;
grant select(id,owner_id,business_id,actor_id,order_id,reference,currency,confirmed_at,stock_applied,lines,tax_to_cost) on public.purchase_receipt_operations to authenticated;
create or replace function public.purchase_receipt_can_read(p_owner uuid,p_business text)
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select auth.uid() is not null and ((p_business is null and p_owner=auth.uid()) or
   (p_business is not null and exists(select 1 from public.businesses b where b.id=p_business and b.owner_id=p_owner)
   and (is_business_owner(p_business) or (is_business_member(p_business) and member_sees_costs(p_business) and
   (has_feature_access(p_business,'purchase_orders_manual') or has_feature_access(p_business,'purchase_orders_auto') or has_feature_access(p_business,'stats_finance') or has_feature_access(p_business,'stats_panorama'))))))
$$;
revoke all on function public.purchase_receipt_can_read(uuid,text) from public,anon;
grant execute on function public.purchase_receipt_can_read(uuid,text) to authenticated;
drop policy if exists purchase_receipt_read on public.purchase_receipt_operations;
create policy purchase_receipt_read on public.purchase_receipt_operations for select to authenticated using (public.purchase_receipt_can_read(owner_id,business_id));

-- Exact canonical magnitudes, only for like dimensions. Never assume density.
create or replace function public.receipt_unit_magnitude(u text) returns numeric
language sql immutable set search_path=public,pg_temp as $$
 select case u when 'gramos' then 1 when 'kilogramos' then 1000 when 'onzas' then 28.349523125 when 'libras' then 453.59237
 when 'mililitros' then 1 when 'litros' then 1000 when 'onzas líquidas' then 29.5735295625 when 'galones' then 3785.411784 when 'unidad' then 1 else null end;
$$;
revoke all on function public.receipt_unit_magnitude(text) from public,anon,authenticated;

-- Replaces no existing path until the new app sends the operation explicitly.
-- Same operation id + same payload returns original confirmation, different payload is rejected.
-- All price observations are in the confirmed unit, never automatically replace recipe price.
create or replace function public.confirm_purchase_receipt(
  p_id uuid,p_business text,p_epoch uuid,p_order_id text,p_expected_order jsonb,
  p_lines jsonb,p_currency text,p_apply_stock boolean,p_tax_to_cost numeric default null,p_reference text default null
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  actor uuid:=auth.uid(); owner uuid; tier text; owner_currency text; eligible_stock boolean; expected_epoch uuid;
  previous public.purchase_receipt_operations%rowtype; po public.purchase_orders%rowtype;
  fingerprint text; l jsonb; item jsonb; order_key text; rec_lines jsonb:='[]'; now_at timestamptz:=now();
  ing public.ingredients%rowtype; inv public.inventory_items%rowtype;
  qty numeric; known_qty numeric; known_money numeric; weighted numeric; unit_cost numeric;
  prev_stock numeric; new_stock numeric; min_stock numeric; state text; pdata jsonb; inv_data jsonb;
  pack_content numeric; pack_unit text; pack_qty numeric;
  line_count int; result_count int:=0; line_tax numeric; tax_factor numeric:=1; unknown int:=0; iid text;
begin
  if actor is null or p_id is null or p_apply_stock is null or p_epoch is null then raise exception 'receipt_forbidden' using errcode='42501'; end if;
  if p_business is null then owner:=actor;
  else
    select b.owner_id into owner from public.businesses b where b.id=p_business;
    if owner is null or business_is_locked(p_business) or not (actor=owner or
      (is_business_member(p_business) and member_sees_costs(p_business) and (has_feature_access(p_business,'purchase_orders_manual') or has_feature_access(p_business,'purchase_orders_auto'))))
    then raise exception 'receipt_forbidden' using errcode='42501'; end if;
  end if;
  select case when ap.plan_expires_at is null or ap.plan_expires_at>now() then ap.plan_slug else 'foodie' end into tier from public.account_plans ap where ap.account_id=owner;
  if coalesce(tier,'foodie') not in ('home-cook','chef-de-partie','sous-chef','chef-ejecutivo') then raise exception 'receipt_plan' using errcode='42501'; end if;
  eligible_stock:=tier in ('chef-de-partie','sous-chef','chef-ejecutivo');
  if p_apply_stock is distinct from eligible_stock then raise exception 'receipt_stock_plan' using errcode='42501'; end if;
  if p_apply_stock and p_business is not null and actor<>owner and not has_feature_access(p_business,'inventory') then raise exception 'receipt_inventory_permission' using errcode='42501'; end if;
  -- Same epoch used by existing workspace recovery: a pre-wipe draft cannot recreate data.
  lock table public.workspace_pos_epochs in row exclusive mode;
  expected_epoch:=public.pos_workspace_epoch(p_business);
  if p_epoch is distinct from expected_epoch then raise exception 'receipt_workspace_changed' using errcode='42501'; end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 2000 or octet_length(p_lines::text)>1000000
    or (p_reference is not null and (length(p_reference)>200 or p_reference~'[[:cntrl:]]'))
    or (p_currency is not null and p_currency !~ '^[A-Z]{3}$') or (p_tax_to_cost is not null and p_tax_to_cost not between 0 and 1)
    or (p_order_id is null and p_expected_order is not null) or (p_order_id is not null and (p_expected_order is null or length(p_order_id)>200))
  then raise exception 'receipt_invalid' using errcode='22023'; end if;
  select nullif(upper(pr.currency),'') into owner_currency from public.profiles pr where pr.id=owner;
  -- An attached order is in the account currency, not a quoted foreign-currency invoice.
  if p_order_id is not null and p_currency is not null and p_currency is distinct from owner_currency then raise exception 'receipt_currency_review' using errcode='22023'; end if;
  -- Locks owner first, then rows in stable ingredient ID order (avoid deadlocks).
  perform pg_advisory_xact_lock(hashtextextended('purchase_receipt:'||owner::text,0));
  fingerprint:=encode(sha256(convert_to(jsonb_build_object('owner',owner,'actor',actor,'business',p_business,'epoch',p_epoch,'order',p_order_id,'expectedOrder',p_expected_order,'lines',p_lines,'currency',p_currency,'stock',p_apply_stock,'tax',p_tax_to_cost,'reference',p_reference)::text,'UTF8')),'hex');
  select * into previous from public.purchase_receipt_operations r where r.id=p_id;
  if found then
    if previous.owner_id<>owner or previous.actor_id<>actor or previous.business_id is distinct from p_business or previous.request_fingerprint<>fingerprint then raise exception 'receipt_conflict' using errcode='23505'; end if;
    return jsonb_build_object('id',p_id,'confirmedAt',previous.confirmed_at,'stockApplied',previous.stock_applied,'replayed',true);
  end if;
  -- Check each line before any mutation. Null means price not known, not free.
  for l in select value from jsonb_array_elements(p_lines) loop
    if jsonb_typeof(l) is distinct from 'object' or (l-array['ingredientId','quantity','unit','unitCost','supplierId','orderLineKey','taxRate','presentationId','packageQuantity','packageContent','packageUnit']::text[])<>'{}'::jsonb
      or jsonb_typeof(l->'ingredientId') is distinct from 'string' or length(l->>'ingredientId') not between 1 and 200
      or jsonb_typeof(l->'unit') is distinct from 'string' or l->>'unit' not in ('gramos','kilogramos','mililitros','litros','onzas','onzas líquidas','onzas fluidas','libras','galones','unidad')
      or jsonb_typeof(l->'quantity') is distinct from 'number' or (l->>'quantity')::numeric not between 0 and 1000000000
      or (p_order_id is null and (l->>'quantity')::numeric<=0)
      or (l->'unitCost' is not null and jsonb_typeof(l->'unitCost') not in ('null','number'))
      or (l->>'unitCost' is not null and ((l->>'unitCost')::numeric not between 0 and 1000000000 or p_currency is null))
      or (l->'taxRate' is not null and jsonb_typeof(l->'taxRate') not in ('null','number'))
      or (l->>'taxRate' is not null and (l->>'taxRate')::numeric not between 0 and 1)
      or (l->>'supplierId' is not null and (jsonb_typeof(l->'supplierId') is distinct from 'string' or length(l->>'supplierId')>100))
      or (p_order_id is null and l->>'orderLineKey' is not null)
      or (p_order_id is not null and (jsonb_typeof(l->'orderLineKey') is distinct from 'string' or length(l->>'orderLineKey') not between 1 and 200))
    then raise exception 'receipt_line_invalid' using errcode='22023'; end if;
    select * into ing from public.ingredients i where i.id=l->>'ingredientId' and i.owner_id=owner and i.business_id is not distinct from p_business;
    if not found or ing.data->>'unit' is distinct from l->>'unit' then raise exception 'receipt_stale_ingredient' using errcode='40001'; end if;
    -- Optional supplier is verified against the scoped catalog, not inferred from a GTIN.
    if l->>'supplierId' is not null and not exists(select 1 from public.barcode_providers bp where bp.id::text=l->>'supplierId' and bp.owner_id=owner and bp.business_id is not distinct from p_business) then raise exception 'receipt_supplier_invalid' using errcode='42501'; end if;
    if l->>'presentationId' is not null then
      if jsonb_typeof(l->'presentationId') is distinct from 'string' or jsonb_typeof(l->'packageQuantity') is distinct from 'number'
        or jsonb_typeof(l->'packageContent') is distinct from 'number' or jsonb_typeof(l->'packageUnit') is distinct from 'string'
      then raise exception 'receipt_presentation_invalid' using errcode='22023'; end if;
      select p.content,p.unit into pack_content,pack_unit from public.barcode_presentations p where p.id::text=l->>'presentationId' and p.owner_id=owner and p.business_id is not distinct from p_business and p.ingredient_id=l->>'ingredientId' and p.archived_at is null for share;
      pack_qty:=(l->>'packageQuantity')::numeric;
      if not found or pack_content is distinct from (l->>'packageContent')::numeric or pack_unit is distinct from l->>'packageUnit'
        or pack_qty not between 0 and 1000000000 or barcode_unit_dimension(pack_unit) is null or barcode_unit_dimension(pack_unit) is distinct from barcode_unit_dimension(l->>'unit')
        or abs(pack_qty*pack_content*receipt_unit_magnitude(pack_unit)/receipt_unit_magnitude(l->>'unit')-(l->>'quantity')::numeric)>0.000001*greatest(1,(l->>'quantity')::numeric)
      then raise exception 'receipt_presentation_changed' using errcode='40001'; end if;
    elsif l->>'packageQuantity' is not null or l->>'packageContent' is not null or l->>'packageUnit' is not null then
      raise exception 'receipt_presentation_invalid' using errcode='22023';
    end if;
    if (l->>'quantity')::numeric>0 and l->>'unitCost' is null then unknown:=unknown+1; end if;
  end loop;
  if not exists(select 1 from jsonb_array_elements(p_lines) x where (x->>'quantity')::numeric>0) then raise exception 'receipt_empty' using errcode='22023'; end if;
  if p_order_id is not null then
    select * into po from public.purchase_orders o where o.id=p_order_id and o.owner_id=owner and o.business_id is not distinct from p_business for update;
    if not found or po.data is distinct from p_expected_order or po.data->>'status' in ('received','cancelled') then raise exception 'receipt_order_changed' using errcode='40001'; end if;
    if jsonb_typeof(po.data->'items') is distinct from 'array' or jsonb_array_length(po.data->'items')<>jsonb_array_length(p_lines)
      or (select count(distinct value->>'orderLineKey') from jsonb_array_elements(p_lines))<>jsonb_array_length(p_lines)
    then raise exception 'receipt_order_lines' using errcode='22023'; end if;
    for item,line_count in select value,ordinality::int from jsonb_array_elements(po.data->'items') with ordinality loop
      order_key:=coalesce(nullif(item->>'id',''),'#'||(line_count-1)::text);
      select value into l from jsonb_array_elements(p_lines) where value->>'orderLineKey'=order_key;
      if not found or item->>'ingredientId' is distinct from l->>'ingredientId' or item->>'unit' is distinct from l->>'unit' then raise exception 'receipt_order_line_changed' using errcode='40001'; end if;
      -- Old stored receipt schema expects a numeric cost. Keep UNKNOWN explicitly flagged;
      -- updated summaries must never present that sentinel as an observed zero price.
      rec_lines:=rec_lines||jsonb_build_array(jsonb_build_object('key',order_key,'quantity',(l->>'quantity')::numeric,'unitCost',coalesce((l->>'unitCost')::numeric,0),'priceKnown',l->>'unitCost' is not null)||case when l->>'presentationId' is null then '{}'::jsonb else jsonb_build_object('presentationSnapshot',jsonb_build_object('id',l->>'presentationId','unit',l->>'packageUnit','content',(l->>'packageContent')::numeric,'packs',(l->>'packageQuantity')::numeric)) end);
    end loop;
    if coalesce((po.data->>'subtotal')::numeric,0)>0 and coalesce((po.data->>'tax')::numeric,0)>0 then
      tax_factor:=1+(po.data->>'tax')::numeric/(po.data->>'subtotal')::numeric*coalesce(p_tax_to_cost,0);
    end if;
  end if;
  -- Lock the current ingredient and stock rows. Stock quantities and observed prices are
  -- accepted only in the ingredient's stored unit. Never use name fallback or infer density.
  for iid in select distinct value->>'ingredientId' from jsonb_array_elements(p_lines) where (value->>'quantity')::numeric>0 order by 1 loop
    select * into ing from public.ingredients i where i.id=iid and i.owner_id=owner and i.business_id is not distinct from p_business for update;
    if not found or exists(select 1 from jsonb_array_elements(p_lines) x where x->>'ingredientId'=iid and x->>'unit' is distinct from ing.data->>'unit') then raise exception 'receipt_stale_ingredient' using errcode='40001'; end if;
    select sum((value->>'quantity')::numeric),coalesce(sum((value->>'quantity')::numeric) filter(where value->>'unitCost' is not null),0),
      coalesce(sum((value->>'quantity')::numeric*(value->>'unitCost')::numeric*(case when p_order_id is not null then tax_factor else 1+coalesce((value->>'taxRate')::numeric,0)*coalesce(p_tax_to_cost,0) end)) filter(where value->>'unitCost' is not null),0)
    into qty,known_qty,known_money from jsonb_array_elements(p_lines) where value->>'ingredientId'=iid;
    if qty<=0 or qty>1000000000 then raise exception 'receipt_quantity_invalid' using errcode='22023'; end if;
    if not p_apply_stock then continue; end if;
    select * into inv from public.inventory_items i where i.id=iid and i.owner_id=owner and i.business_id is not distinct from p_business for update;
    if found then
      if inv.data->>'unit' is distinct from ing.data->>'unit' then raise exception 'receipt_stock_unit_changed' using errcode='40001'; end if;
      inv_data:=inv.data;
    else
      if exists(select 1 from public.inventory_items i where i.id=iid) then raise exception 'receipt_stock_conflict' using errcode='40001'; end if;
      inv_data:=jsonb_strip_nulls(jsonb_build_object('id',iid,'name',ing.name,'category',ing.category,'unit',ing.data->>'unit','currentStock',null,'minStock',0,'price',coalesce((ing.data->'pricing'->>'purchasePrice')::numeric,0),'supplier',ing.data->>'supplier','presentation',ing.data->>'presentation','status','normal'));
    end if;
    prev_stock:=coalesce((inv_data->>'currentStock')::numeric,0);new_stock:=prev_stock+qty;min_stock:=coalesce((inv_data->>'minStock')::numeric,0);
    state:=case when new_stock<=min_stock then 'critical' when new_stock<=2*min_stock then 'low' else 'normal' end;
    inv_data:=inv_data||jsonb_build_object('currentStock',new_stock,'status',state,'lastUpdated',now_at,'stockReceipts',(case when jsonb_typeof(inv_data->'stockReceipts')='array' then inv_data->'stockReceipts' else '[]'::jsonb end)||jsonb_build_array(jsonb_build_object('quantity',qty,'at',now_at)));
    insert into public.inventory_items(id,owner_id,business_id,data) values(iid,owner,p_business,inv_data)
      on conflict(id) do update set data=excluded.data where inventory_items.owner_id=excluded.owner_id and inventory_items.business_id is not distinct from excluded.business_id;
    if not found then raise exception 'receipt_stock_conflict' using errcode='40001'; end if;
    result_count:=result_count+1;
    -- No weighted average / last purchase update if any units in this group lacked
    -- real cost. Preserve previous confirmed valuation rather than invent a price.
    if known_qty=qty and p_currency=owner_currency and jsonb_typeof(ing.data->'pricing')='object' then
      unit_cost:=known_money/known_qty;pdata:=ing.data->'pricing';
      weighted:=case when greatest(prev_stock,0)>0 and pdata->>'weightedAverageCost' is not null then
        (greatest(prev_stock,0)*(pdata->>'weightedAverageCost')::numeric+known_money)/(greatest(prev_stock,0)+qty) else unit_cost end;
      pdata:=pdata||jsonb_build_object('weightedAverageCost',weighted,'weightedAverageQuantity',greatest(prev_stock,0)+qty,'lastPurchasePrice',unit_cost,'lastPurchaseAt',now_at,'previousPurchasePrice',pdata->'lastPurchasePrice');
      update public.ingredients set data=jsonb_set(ing.data,'{pricing}',pdata),updated_at=now_at where id=iid and owner_id=owner and business_id is not distinct from p_business;
    end if;
  end loop;
  insert into public.purchase_receipt_operations(id,owner_id,business_id,actor_id,order_id,reference,currency,confirmed_at,stock_applied,lines,request_fingerprint,tax_to_cost)
    values(p_id,owner,p_business,actor,p_order_id,p_reference,p_currency,now_at,p_apply_stock,p_lines,fingerprint,p_tax_to_cost);
  if p_order_id is not null then
    update public.purchase_orders set data=po.data||jsonb_build_object('status','received','receivedAt',now_at,'receipt',jsonb_strip_nulls(jsonb_build_object('at',now_at,'lines',rec_lines,'invoiceNumber',p_reference)),'receiptOperationId',p_id,'receiptCurrency',p_currency,'receiptUnknownPriceLines',unknown)||case when p_tax_to_cost is null then '{}'::jsonb else jsonb_build_object('taxToCost',p_tax_to_cost) end where id=p_order_id and owner_id=owner and business_id is not distinct from p_business;
    if not found then raise exception 'receipt_order_changed' using errcode='40001'; end if;
  end if;
  -- Audit logged atomically with confirmation, only minimal count and no private prices.
  insert into public.activity_log(business_id,user_id,user_name,module,action,entity_label,metadata,is_notification)
    select p_business,actor,coalesce(nullif(u.raw_user_meta_data->>'name',''),u.email,'User'),'ordenes_compra','received',null,jsonb_build_object('receiptId',p_id,'lineCount',jsonb_array_length(p_lines),'stockApplied',p_apply_stock,'unknownPriceLines',unknown),false from auth.users u where u.id=actor;
  return jsonb_build_object('id',p_id,'confirmedAt',now_at,'stockApplied',p_apply_stock,'replayed',false,'stockRows',result_count,'unknownPriceLines',unknown);
end; $$;
revoke all on function public.confirm_purchase_receipt(uuid,text,uuid,text,jsonb,jsonb,text,boolean,numeric,text) from public,anon;
grant execute on function public.confirm_purchase_receipt(uuid,text,uuid,text,jsonb,jsonb,text,boolean,numeric,text) to authenticated;

-- Older browser tabs may still write whole purchase-order JSON objects. Once a
-- transactional receipt exists, do not allow stale writes to erase its immutable
-- receipt, original delivery state, or currency. Ordinary editing of unrelated
-- metadata and recording legacy returns remain compatible.
create or replace function public.guard_atomic_receipt_order() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if auth.uid() is null then return new; end if;
 if tg_op='UPDATE' and old.data->>'receiptOperationId' is not null then
  if new.data->>'receiptOperationId' is distinct from old.data->>'receiptOperationId' or new.data->'receipt' is distinct from old.data->'receipt'
   or new.data->>'status' is distinct from old.data->>'status' or new.data->>'receivedAt' is distinct from old.data->>'receivedAt'
   or new.data->'receiptCurrency' is distinct from old.data->'receiptCurrency' or new.data->'receiptUnknownPriceLines' is distinct from old.data->'receiptUnknownPriceLines'
   or new.data->'items' is distinct from old.data->'items' or new.data->'subtotal' is distinct from old.data->'subtotal' or new.data->'tax' is distinct from old.data->'tax' or new.data->'taxToCost' is distinct from old.data->'taxToCost'
   then raise exception 'receipt_immutable' using errcode='40001'; end if;
 elsif new.data->>'receiptOperationId' is not null then
  if not exists(select 1 from public.purchase_receipt_operations r where r.id::text=new.data->>'receiptOperationId' and r.order_id=new.id and r.owner_id=new.owner_id and r.business_id is not distinct from new.business_id and r.actor_id=auth.uid()) then
   raise exception 'receipt_marker_forbidden' using errcode='42501';
  end if;
 end if; return new;
end; $$;
revoke all on function public.guard_atomic_receipt_order() from public,anon,authenticated;
drop trigger if exists guard_atomic_receipt_order on public.purchase_orders;
create trigger guard_atomic_receipt_order before insert or update on public.purchase_orders for each row execute function public.guard_atomic_receipt_order();

-- Include verified receipts in full workspace backup/restore; normalize only new tables absent from earlier snapshots.
create or replace function public.workspace_recovery_tables() returns text[]
language sql immutable set search_path=public,pg_temp as $$
 select array['businesses','business_members','business_invites','ingredients','recipes','recipes_trash','inventory_items','inventory_snapshots','menus','purchase_orders','invoices','sales_imports','pos_column_mappings','dish_name_mappings','pos_data','products','inventory_count_sheets','live_service_cards','recipe_drafts','activity_log','barcode_providers','barcode_presentations','barcode_aliases','barcode_ingredient_providers','purchase_receipt_operations']::text[];
$$;
create or replace function public.workspace_recovery_insert(p_account uuid,p_payload jsonb) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare t text; cur jsonb; expected jsonb:=p_payload;
begin
 foreach t in array array['barcode_providers','barcode_presentations','barcode_aliases','barcode_ingredient_providers','purchase_receipt_operations'] loop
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
