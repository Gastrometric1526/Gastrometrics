-- Atomic recipe-reference replacement. Security invoker + explicit owner and
-- locked-business checks; only existing row data may be modified. No deletion.
create or replace function public.replace_ingredient_references(
  p_business text, p_expected_recipes jsonb, p_expected_ingredients jsonb,
  p_recipe_updates jsonb, p_ingredient_updates jsonb
) returns boolean language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  actor uuid := auth.uid();
  actual jsonb;
  changed integer;
begin
  if actor is null or (p_business is not null and
    (not is_business_owner(p_business) or business_is_locked(p_business))) then
    raise exception 'replacement-forbidden' using errcode = '42501';
  end if;
  if jsonb_typeof(p_expected_recipes) is distinct from 'array' or jsonb_typeof(p_expected_ingredients) is distinct from 'array'
    or jsonb_typeof(p_recipe_updates) is distinct from 'array' or jsonb_typeof(p_ingredient_updates) is distinct from 'array'
    or jsonb_array_length(p_recipe_updates) = 0 then raise exception 'replacement-invalid'; end if;

  -- Deterministic locking of current rows; compare exact raw data to the reviewed
  -- snapshot. Concurrent additions are not deleted or overwritten.
  perform 1 from public.ingredients where owner_id=actor and business_id is not distinct from p_business order by id for update;
  perform 1 from public.recipes where owner_id=actor and business_id is not distinct from p_business order by id for update;
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'classification',classification,'is_sub_recipe',is_sub_recipe,'data',data) order by id),'[]')
    into actual from public.recipes where owner_id=actor and business_id is not distinct from p_business;
  if actual is distinct from p_expected_recipes then raise exception 'replacement-stale' using errcode='40001'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'category',category,'data',data) order by id),'[]')
    into actual from public.ingredients where owner_id=actor and business_id is not distinct from p_business;
  if actual is distinct from p_expected_ingredients then raise exception 'replacement-stale' using errcode='40001'; end if;

  -- A synced migration to another business must not drift silently. This flow
  -- is intentionally limited to one tenant scope; edit the original in its form.
  if exists (select 1 from public.recipes r where r.owner_id=actor and
    r.data->'metadata'->'syncedFrom'->>'businessId'=coalesce(p_business,'main') and
    r.data->'metadata'->'syncedFrom'->>'recipeId' in (select x->>'id' from jsonb_array_elements(p_recipe_updates) x)) then
    raise exception 'replacement-synced';
  end if;

  update public.ingredients i set data=x.data
    from jsonb_to_recordset(p_ingredient_updates) as x(id text,data jsonb)
    where i.id=x.id and i.owner_id=actor and i.business_id is not distinct from p_business
    and jsonb_typeof(x.data)='object';
  get diagnostics changed = row_count;
  if changed<>jsonb_array_length(p_ingredient_updates) then raise exception 'replacement-stale'; end if;
  update public.recipes r set data=x.data
    from jsonb_to_recordset(p_recipe_updates) as x(id text,data jsonb)
    where r.id=x.id and r.owner_id=actor and r.business_id is not distinct from p_business
    and jsonb_typeof(x.data)='object' and r.data->'metadata'->'syncedFrom' is null;
  get diagnostics changed = row_count;
  if changed<>jsonb_array_length(p_recipe_updates) then raise exception 'replacement-stale'; end if;
  return true;
end;
$$;
revoke all on function public.replace_ingredient_references(text,jsonb,jsonb,jsonb,jsonb) from public,anon;
grant execute on function public.replace_ingredient_references(text,jsonb,jsonb,jsonb,jsonb) to authenticated;

-- Print manifest stores only immutable row IDs/units/factors, never prices,
-- photos, count values, display names or personal notes.
create table if not exists public.inventory_count_sheets (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  business_id text references public.businesses(id) on delete cascade,
  rows jsonb not null check (jsonb_typeof(rows)='array' and jsonb_array_length(rows) between 1 and 20000),
  created_at timestamptz not null default now()
);
create index if not exists inventory_count_sheets_owner_scope on public.inventory_count_sheets(owner_id,business_id);
alter table public.inventory_count_sheets enable row level security;
revoke all on public.inventory_count_sheets from anon,authenticated;
grant select,insert on public.inventory_count_sheets to authenticated;
-- Owner can retain historical bindings after downgrade. Teammates need a
-- currently eligible owner plan and inventory access to read a binding.
create or replace function public.inventory_count_sheet_can_read(p_owner uuid,p_business text)
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
  select case when auth.uid() is null then false
    when p_business is null then auth.uid()=p_owner
    when not exists(select 1 from public.businesses b where b.id=p_business and b.owner_id=p_owner) then false
    when is_business_owner(p_business) then true
    when not is_business_member(p_business) or not has_feature_access(p_business,'inventory') then false
    else exists(select 1 from public.account_plans ap where ap.account_id=p_owner and ap.plan_slug in ('chef-de-partie','sous-chef','chef-ejecutivo') and (ap.plan_expires_at is null or ap.plan_expires_at>now())) end;
$$;
revoke all on function public.inventory_count_sheet_can_read(uuid,text) from public,anon;
grant execute on function public.inventory_count_sheet_can_read(uuid,text) to authenticated;
drop policy if exists inventory_count_sheets_read on public.inventory_count_sheets;
create policy inventory_count_sheets_read on public.inventory_count_sheets for select to authenticated using (public.inventory_count_sheet_can_read(owner_id,business_id));
drop policy if exists inventory_count_sheets_insert on public.inventory_count_sheets;
create policy inventory_count_sheets_insert on public.inventory_count_sheets for insert to authenticated with check (
  (business_id is null and owner_id=auth.uid()) or
  (business_id is not null and (is_business_owner(business_id) or (is_business_member(business_id) and has_feature_access(business_id,'inventory'))))
);
grant delete on public.inventory_count_sheets to authenticated;
drop policy if exists inventory_count_sheets_owner_delete on public.inventory_count_sheets;
create policy inventory_count_sheets_owner_delete on public.inventory_count_sheets for delete to authenticated
using (owner_id=auth.uid() and (business_id is null or is_business_owner(business_id)));

-- Keep sheets after downgrade for owner support/recovery. Creating a sheet and
-- reading it within Inventory require the current inventory plan; team access
-- is never wider than their active membership and specific PDF permissions.
-- Quota is per owner, no silent expiry or deletion: owners may explicitly delete
-- sheets, and a service-role verified restore can reinsert without a paid plan.
create or replace function public.validate_inventory_count_sheet()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare
  actor uuid := auth.uid();
  owner uuid;
  v_count integer;
  v_rows bigint;
begin
  if jsonb_typeof(new.rows) is distinct from 'array' or jsonb_array_length(new.rows) not between 1 and 20000
    or octet_length(new.rows::text)>2000000 then raise exception 'count-sheet-invalid'; end if;
  if exists(
    select 1 from jsonb_array_elements(new.rows) with ordinality as x(r,n)
    where jsonb_typeof(r) is distinct from 'object' or
      (r - array['id','code','unit','presentation','packageContent','factor']::text[]) <> '{}'::jsonb or
      jsonb_typeof(r->'id') is distinct from 'string' or length(r->>'id') not between 1 and 200 or
      r->>'code' is distinct from ('R'||lpad(n::text,5,'0')) or
      r->>'unit' is null or r->>'unit' not in ('gramos','kilogramos','mililitros','litros','onzas','onzas líquidas','libras','galones','unidad') or
      (r ? 'presentation' and (r->>'presentation' is null or r->>'presentation' not in ('Lata','Botella','Frasco','Caja','Bolsa','Bote','Paquete','Envase plástico','Saco','Tarrina','Tetra Pak','Ampolla','Sobre','Granel'))) or
      jsonb_typeof(r->'packageContent') is distinct from 'number' or jsonb_typeof(r->'factor') is distinct from 'number' or
      case when jsonb_typeof(r->'packageContent')='number' and jsonb_typeof(r->'factor')='number' then
        (r->>'packageContent')::numeric < 0 or (r->>'packageContent')::numeric > 1000000000 or
        (r->>'factor')::numeric <= 0 or ((r->>'factor')::numeric <> 1 and
          ((r->>'factor')::numeric <> (r->>'packageContent')::numeric or not (r ? 'presentation')))
      else true end
  ) or (select count(distinct r->>'id') from jsonb_array_elements(new.rows) r)<>jsonb_array_length(new.rows)
  then raise exception 'count-sheet-invalid'; end if;
  if new.business_id is null then owner:=new.owner_id;
  else select owner_id into owner from public.businesses where id=new.business_id; end if;
  if owner is null or owner<>new.owner_id then raise exception 'count-sheet-forbidden' using errcode='42501'; end if;
  if actor is null then return new; end if; -- verified service backup restore only; no anonymous table grant.
  if not exists(select 1 from public.account_plans ap where ap.account_id=owner and
      ap.plan_slug in ('chef-de-partie','sous-chef','chef-ejecutivo') and (ap.plan_expires_at is null or ap.plan_expires_at>now()))
    or (new.business_id is null and actor<>owner)
    or (new.business_id is not null and (business_is_locked(new.business_id) or
      (actor<>owner and (not is_business_member(new.business_id) or not has_feature_access(new.business_id,'inventory') or
        not exists(select 1 from public.team_members tm where tm.owner_id=owner and tm.invited_user_id=actor and tm.pdf_access in ('cliente','administrativo')) or
        (has_feature_access(new.business_id,'parts_v1') and not has_feature_access(new.business_id,'pdf.inventory'))))))
    then raise exception 'count-sheet-forbidden' using errcode='42501'; end if;
  -- Authoritative product binding to the same owner's current tenant scope.
  if exists(
    select 1 from jsonb_array_elements(new.rows) r
    left join public.ingredients i on i.id=r->>'id' and i.owner_id=owner and i.business_id is not distinct from new.business_id
    where i.id is null or i.data->>'unit' is distinct from r->>'unit'
      or nullif(i.data->>'presentation','') is distinct from r->>'presentation'
      or (r->>'packageContent')::numeric is distinct from
        (case
          when jsonb_typeof(i.data->'originalNetContent')='number' and (i.data->>'originalNetContent')::numeric<>0 then greatest(0,(i.data->>'originalNetContent')::numeric)
          when jsonb_typeof(i.data->'pricing'->'netContent')='number' then greatest(0,(i.data->'pricing'->>'netContent')::numeric)
          else 0 end)
  ) then raise exception 'count-sheet-stale' using errcode='40001'; end if;
  perform pg_advisory_xact_lock(hashtextextended('inventory_count_sheets:'||owner::text,0));
  select count(*),coalesce(sum(jsonb_array_length(rows)),0) into v_count,v_rows from public.inventory_count_sheets where owner_id=owner;
  if v_count>=250 or v_rows+jsonb_array_length(new.rows)>100000 then raise exception 'count-sheet-limit'; end if;
  return new;
end;
$$;
revoke all on function public.validate_inventory_count_sheet() from public,anon,authenticated;
drop trigger if exists validate_inventory_count_sheet on public.inventory_count_sheets;
create trigger validate_inventory_count_sheet before insert on public.inventory_count_sheets for each row execute function public.validate_inventory_count_sheet();
