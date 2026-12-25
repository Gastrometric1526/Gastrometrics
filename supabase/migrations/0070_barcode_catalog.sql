-- Additive private barcode catalogue. All existing ingredient/product/recipe IDs
-- and costs remain unchanged. No external registry and no stock writes.
create table if not exists public.barcode_providers (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete cascade,
 business_id text references public.businesses(id) on delete cascade,
 name text not null check(length(btrim(name)) between 1 and 200),
 created_at timestamptz not null default now(), archived_at timestamptz
);
create table if not exists public.barcode_presentations (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete cascade,
 business_id text references public.businesses(id) on delete cascade,
 ingredient_id text references public.ingredients(id) on delete set null,
 ingredient_key text not null, label text not null check(length(btrim(label)) between 1 and 200),
 unit text not null check(unit in ('gramos','kilogramos','mililitros','litros','onzas','onzas líquidas','libras','galones','unidad')),
 content numeric not null check(content>0 and content<=1000000000),
 created_at timestamptz not null default now(), archived_at timestamptz,
 check((ingredient_id is not null and ingredient_id=ingredient_key) or (ingredient_id is null and archived_at is not null))
);
create table if not exists public.barcode_aliases (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete cascade,
 business_id text references public.businesses(id) on delete cascade,
 entity_type text not null check(entity_type in ('ingredient','product','recipe')),
 entity_key text not null,
 ingredient_id text references public.ingredients(id) on delete set null,
 product_id text references public.products(id) on delete set null,
 recipe_id text references public.recipes(id) on delete set null,
 presentation_id uuid references public.barcode_presentations(id) on delete set null,
 presentation_key uuid,
 kind text not null check(kind in ('gtin','internal','private')),
 canonical text not null check(octet_length(canonical) between 1 and 128),
 provider_id uuid references public.barcode_providers(id) on delete set null,
 provider_key uuid,
 market text,
 created_at timestamptz not null default now(), archived_at timestamptz,
 check(kind<>'private' or (market is not null and market~'^[A-Z]{2}$' and provider_key is not null and ((provider_id is not null and provider_id=provider_key) or (provider_id is null and archived_at is not null)))),
 check(kind='private' or (provider_id is null and provider_key is null and market is null)),
 check(presentation_id is not distinct from presentation_key or (presentation_id is null and archived_at is not null)),
 check((entity_type='ingredient' and product_id is null and recipe_id is null and ((ingredient_id is not null and ingredient_id=entity_key) or (ingredient_id is null and archived_at is not null))) or
       (entity_type='product' and ingredient_id is null and recipe_id is null and presentation_id is null and ((product_id is not null and product_id=entity_key) or (product_id is null and archived_at is not null))) or
       (entity_type='recipe' and ingredient_id is null and product_id is null and presentation_id is null and ((recipe_id is not null and recipe_id=entity_key) or (recipe_id is null and archived_at is not null))))
);
create table if not exists public.barcode_ingredient_providers (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete cascade,
 business_id text references public.businesses(id) on delete cascade,
 ingredient_id text not null references public.ingredients(id) on delete cascade,
 provider_id uuid not null references public.barcode_providers(id) on delete cascade,
 created_at timestamptz not null default now(), unique(ingredient_id,provider_id)
);
-- Lifetime trial counts a unique account-scoped entity once, without expiry,
-- personal data, raw scanned code, business FK, or any billing side effect.
create table if not exists public.barcode_trial_usage (
 owner_id uuid not null references auth.users(id) on delete cascade,
 entity_type text not null check(entity_type in ('ingredient','product','recipe')),
 entity_key text not null, created_at timestamptz not null default now(),
 primary key(owner_id,entity_type,entity_key)
);
create unique index if not exists barcode_alias_identity_idx on public.barcode_aliases
 (owner_id,coalesce(business_id,''),kind,canonical,coalesce(provider_key,'00000000-0000-0000-0000-000000000000'::uuid),coalesce(market,''));
create unique index if not exists barcode_internal_entity_idx on public.barcode_aliases
 (owner_id,coalesce(business_id,''),entity_type,entity_key) where kind='internal';
create index if not exists barcode_alias_target_idx on public.barcode_aliases(owner_id,business_id,entity_type,entity_key);
create index if not exists barcode_presentation_target_idx on public.barcode_presentations(owner_id,business_id,ingredient_key);
create index if not exists barcode_provider_scope_idx on public.barcode_providers(owner_id,business_id);
create index if not exists barcode_ingredient_provider_scope_idx on public.barcode_ingredient_providers(owner_id,business_id);
do $$ declare t text; begin
 foreach t in array array['barcode_providers','barcode_presentations','barcode_aliases','barcode_ingredient_providers','barcode_trial_usage'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
 end loop;
end $$;

-- Catalog identity remains reserved and historical metadata immutable if linked
-- target disappears. FK SET NULL triggers archive, preserving original entity_key.
create or replace function public.barcode_archive_missing_target()
returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if tg_table_name='barcode_presentations' then
  if old.ingredient_id is not null and new.ingredient_id is null then new.archived_at:=coalesce(new.archived_at,now()); end if;
 else
  if (old.ingredient_id is not null and new.ingredient_id is null) or
     (old.product_id is not null and new.product_id is null) or
     (old.recipe_id is not null and new.recipe_id is null) or
     (old.presentation_id is not null and new.presentation_id is null) or
     (old.provider_id is not null and new.provider_id is null) then new.archived_at:=coalesce(new.archived_at,now()); end if;
 end if;
 return new;
end $$;
revoke all on function public.barcode_archive_missing_target() from public,anon,authenticated;
drop trigger if exists barcode_presentation_missing on public.barcode_presentations;
create trigger barcode_presentation_missing before update on public.barcode_presentations for each row execute function public.barcode_archive_missing_target();
drop trigger if exists barcode_alias_missing on public.barcode_aliases;
create trigger barcode_alias_missing before update on public.barcode_aliases for each row execute function public.barcode_archive_missing_target();

-- Normalize resolver input at the API before passing canonical values; enforce
-- identity shape/checksum again in SQL so a direct RPC cannot bypass it.
create or replace function public.barcode_valid_gtin(p text) returns boolean
language plpgsql immutable set search_path=public,pg_temp as $$
declare n int:=0; i int;
begin
 if p is null or p !~ '^[0-9]{14}$' or p='00000000000000' then return false; end if;
 for i in 1..13 loop n:=n+substr(p,i,1)::int*(case when i%2=1 then 3 else 1 end); end loop;
 return (10-n%10)%10=right(p,1)::int;
end $$;

-- 128-bit UUID encoded RFC4648 base32 (26 chars, no padding, opaque).
create or replace function public.barcode_internal_token() returns text
language plpgsql volatile set search_path=public,pg_temp as $$
declare b bytea:=uuid_send(gen_random_uuid()); result text:=''; v int; i int; j int; bitpos int; alphabet text:='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
begin
 for i in 0..25 loop
  v:=0;
  for j in 0..4 loop
   bitpos:=i*5+j;
   v:=v*2+case when bitpos<128 then (get_byte(b,bitpos/8)>>(7-bitpos%8))&1 else 0 end;
  end loop;
  result:=result||substr(alphabet,v+1,1);
 end loop;
 return result;
end $$;
revoke all on function public.barcode_internal_token(),public.barcode_valid_gtin(text) from public,anon,authenticated;
create or replace function public.barcode_gtin_scope(p text) returns text
language sql immutable set search_path=public,pg_temp as $$
 select case when p like '000000%' then case when substr(p,7,1) in ('0','2') then 'restricted' else 'global' end
  when substr(p,2)~'^(05|98[1-4]|99)' then 'coupon'
  when substr(p,2)~'^(02|04|2|0000000|00000[1-9][0-9]|000[1-7][0-9]{3})' then 'restricted' else 'global' end;
$$;
revoke all on function public.barcode_gtin_scope(text) from public,anon,authenticated;



create or replace function public.barcode_unit_dimension(p text) returns text
language sql immutable set search_path=public,pg_temp as $$
 select case when p in ('gramos','kilogramos','onzas','libras') then 'mass'
 when p in ('mililitros','litros','onzas líquidas','galones') then 'volume'
 when p='unidad' then 'count' else null end;
$$;
revoke all on function public.barcode_unit_dimension(text) from public,anon,authenticated;

-- Imported catalog workbook is an exact, same-tenant snapshot of optional
-- identity metadata. Existing rows must match byte-for-byte after typed parsing;
-- conflicts never overwrite or unarchive. No ingredient/product creation or
-- name matching occurs. Historical null FKs only allowed on archived rows.
create or replace function public.barcode_import_snapshot(p_owner uuid,p_business text,p_snapshot jsonb)
returns int language plpgsql security definer set search_path=public,pg_temp as $$
declare r jsonb; total int:=0; v public.barcode_providers%rowtype; p public.barcode_presentations%rowtype;
 a public.barcode_aliases%rowtype; j public.barcode_ingredient_providers%rowtype; k text;
begin
 if jsonb_typeof(p_snapshot) is distinct from 'object' or p_snapshot->>'version' is distinct from '1' or
    p_snapshot->>'businessId' is distinct from p_business then raise exception 'barcode_invalid_import'; end if;
 foreach k in array array['providers','presentations','aliases','associations'] loop
  if jsonb_typeof(p_snapshot->k) is distinct from 'array' then raise exception 'barcode_invalid_import'; end if;
  total:=total+jsonb_array_length(p_snapshot->k);
 end loop;
 if total>10000 or octet_length(p_snapshot::text)>3800000 then raise exception 'barcode_invalid_import'; end if;
 for r in select * from jsonb_array_elements(p_snapshot->'providers') loop
  if jsonb_typeof(r) is distinct from 'object' or r-array['id','name','created_at','archived_at']::text[]<>'{}'::jsonb then raise exception 'barcode_invalid_import'; end if;
  v:=jsonb_populate_record(null::public.barcode_providers,r||jsonb_build_object('owner_id',p_owner,'business_id',p_business));
  if v.id is null or v.created_at is null or v.name is null or v.name~'[[:cntrl:]]' then raise exception 'barcode_invalid_import'; end if;
  insert into public.barcode_providers select v.* on conflict(id) do nothing;
  if not exists(select 1 from public.barcode_providers x where x.id=v.id and to_jsonb(x)=to_jsonb(v)) then raise exception 'barcode_conflict'; end if;
 end loop;
 for r in select * from jsonb_array_elements(p_snapshot->'presentations') loop
  if jsonb_typeof(r) is distinct from 'object' or r-array['id','ingredient_id','ingredient_key','label','unit','content','created_at','archived_at']::text[]<>'{}'::jsonb then raise exception 'barcode_invalid_import'; end if;
  p:=jsonb_populate_record(null::public.barcode_presentations,r||jsonb_build_object('owner_id',p_owner,'business_id',p_business));
  if p.id is null or p.created_at is null or p.ingredient_key is null or p.label is null or p.label~'[[:cntrl:]]' or
   (p.ingredient_id is null and p.archived_at is null) or (p.ingredient_id is not null and
     (p.ingredient_id<>p.ingredient_key or not exists(select 1 from public.ingredients x where x.id=p.ingredient_id and x.owner_id=p_owner and x.business_id is not distinct from p_business))) then raise exception 'barcode_invalid_import'; end if;
  insert into public.barcode_presentations select p.* on conflict(id) do nothing;
  if not exists(select 1 from public.barcode_presentations x where x.id=p.id and to_jsonb(x)=to_jsonb(p)) then raise exception 'barcode_conflict'; end if;
 end loop;
 for r in select * from jsonb_array_elements(p_snapshot->'aliases') loop
  if jsonb_typeof(r) is distinct from 'object' or r-array['id','entity_type','entity_key','ingredient_id','product_id','recipe_id','presentation_id','presentation_key','kind','canonical','provider_id','provider_key','market','created_at','archived_at']::text[]<>'{}'::jsonb then raise exception 'barcode_invalid_import'; end if;
  a:=jsonb_populate_record(null::public.barcode_aliases,r||jsonb_build_object('owner_id',p_owner,'business_id',p_business));
  if a.id is null or a.created_at is null or a.entity_key is null or a.canonical is null or a.kind is null or
     (a.kind='gtin' and (not barcode_valid_gtin(a.canonical) or barcode_gtin_scope(a.canonical)<>'global' or (left(a.canonical,1)='9' and a.presentation_id is not null))) or
     (a.kind='internal' and a.canonical !~ ('^GM-'||case a.entity_type when 'ingredient' then 'I' when 'product' then 'P' else 'R' end||'-[A-Z2-7]{26}$')) or
     (a.kind='private' and (a.canonical!~'^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$' or a.canonical like '%//%' or upper(a.canonical) like 'GM-%' or
        (barcode_valid_gtin(a.canonical) and barcode_gtin_scope(a.canonical)='coupon'))) or
     (a.ingredient_id is not null and not exists(select 1 from public.ingredients x where x.id=a.ingredient_id and x.owner_id=p_owner and x.business_id is not distinct from p_business)) or
     (a.product_id is not null and not exists(select 1 from public.products x where x.id=a.product_id and x.owner_id=p_owner and x.business_id is not distinct from p_business)) or
     (a.recipe_id is not null and not exists(select 1 from public.recipes x where x.id=a.recipe_id and x.owner_id=p_owner and x.business_id is not distinct from p_business)) or
     (a.presentation_id is not null and not exists(select 1 from public.barcode_presentations x where x.id=a.presentation_id and x.owner_id=p_owner and x.business_id is not distinct from p_business and x.ingredient_key=a.entity_key)) or
     (a.provider_id is not null and not exists(select 1 from public.barcode_providers x where x.id=a.provider_id and x.owner_id=p_owner and x.business_id is not distinct from p_business))
   then raise exception 'barcode_invalid_import'; end if;
  insert into public.barcode_aliases select a.* on conflict(id) do nothing;
  if not exists(select 1 from public.barcode_aliases x where x.id=a.id and to_jsonb(x)=to_jsonb(a)) then raise exception 'barcode_conflict'; end if;
 end loop;
 for r in select * from jsonb_array_elements(p_snapshot->'associations') loop
  if jsonb_typeof(r) is distinct from 'object' or r-array['id','ingredient_id','provider_id','created_at']::text[]<>'{}'::jsonb then raise exception 'barcode_invalid_import'; end if;
  j:=jsonb_populate_record(null::public.barcode_ingredient_providers,r||jsonb_build_object('owner_id',p_owner,'business_id',p_business));
  if j.id is null or j.created_at is null or not exists(select 1 from public.ingredients x where x.id=j.ingredient_id and x.owner_id=p_owner and x.business_id is not distinct from p_business) or
    not exists(select 1 from public.barcode_providers x where x.id=j.provider_id and x.owner_id=p_owner and x.business_id is not distinct from p_business) then raise exception 'barcode_invalid_import'; end if;
  insert into public.barcode_ingredient_providers select j.* on conflict(id) do nothing;
  if not exists(select 1 from public.barcode_ingredient_providers x where x.id=j.id and to_jsonb(x)=to_jsonb(j)) then raise exception 'barcode_conflict'; end if;
 end loop;
 return total;
end $$;
revoke all on function public.barcode_import_snapshot(uuid,text,jsonb) from public,anon,authenticated;

-- A scoped RPC is the only public entrypoint; no direct read/write privileges.
-- Names only, no ingredient costs, customer/order data or external registry.
create or replace function public.barcode_catalog(p_request jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare actor uuid:=auth.uid(); owner uuid; b text; op text; ctx text; tier int:=0; membership boolean:=false;
 i_kind text; i_code text; provider uuid; v_market text; ident jsonb; target_type text; target_key text;
 ing text; prod text; rec text; pres uuid; row_id uuid; v_name text; v_unit text; v_content numeric;
 a public.barcode_aliases%rowtype; p public.barcode_presentations%rowtype; pvd public.barcode_providers%rowtype;
 v_label text; ing_unit text; archived boolean; matches jsonb:='[]'; remaining int; result_status text;
 r jsonb; result jsonb; k text; existing_id uuid; export_data jsonb;
  batch_id uuid; batch_line jsonb; match_row jsonb; requested_presentation uuid;
  requested_pack jsonb; requested_provider uuid; physical jsonb; n int; batch_count int:=0; stored_content numeric;
begin
 if actor is null then raise exception 'barcode_unauthenticated' using errcode='42501'; end if;
 if jsonb_typeof(p_request) is distinct from 'object' or not (p_request ? 'businessId') or jsonb_typeof(p_request->'businessId') not in ('null','string') or p_request->>'businessId'='' or octet_length(p_request::text)>4000000 then raise exception 'barcode_invalid_request'; end if;
 op:=p_request->>'op'; ctx:=p_request->>'context'; b:=nullif(nullif(p_request->>'businessId','main'),'');
 if op is null or ctx is null or ctx not in ('ingredients','inventory','purchase','sales','pos') then raise exception 'barcode_invalid_request'; end if;
 if b is null then owner:=actor;
 else
  select owner_id into owner from public.businesses where id=b;
  membership:=coalesce(owner<>actor,false);
  if owner is null or (membership and not is_business_member(b)) then raise exception 'barcode_forbidden' using errcode='42501'; end if;
  if op<>'export' and business_is_locked(b) then raise exception 'barcode_forbidden' using errcode='42501'; end if;
 end if;
 select case when ap.plan_expires_at is not null and ap.plan_expires_at<=now() then 0
  when ap.plan_slug='chef-ejecutivo' then 4 when ap.plan_slug='sous-chef' then 3 when ap.plan_slug='chef-de-partie' then 2 when ap.plan_slug='home-cook' then 1 else 0 end
  into tier from public.account_plans ap where ap.account_id=owner;
 tier:=coalesce(tier,0);
 if op='export' then
  if membership or ctx<>'ingredients' then raise exception 'barcode_forbidden' using errcode='42501'; end if;
 elsif ctx='ingredients' then
  if membership and not has_feature_access(b,'ingredients') then raise exception 'barcode_forbidden' using errcode='42501'; end if;
 elsif ctx='purchase' then
  if tier<1 or (membership and not (has_feature_access(b,'purchase_orders_manual') or has_feature_access(b,'purchase_orders_auto'))) then raise exception 'barcode_forbidden' using errcode='42501'; end if;
 elsif ctx='inventory' then
  if tier<2 or (membership and not has_feature_access(b,'inventory')) then raise exception 'barcode_forbidden' using errcode='42501'; end if;
 elsif ctx='sales' then
  if tier<2 or (membership and not has_feature_access(b,'manual_sales')) then raise exception 'barcode_forbidden' using errcode='42501'; end if;
 elsif ctx='pos' then
  if tier<2 or (membership and not pos_member_has_part(b,'pos.orders')) then raise exception 'barcode_forbidden' using errcode='42501'; end if;
 end if;
 if op not in ('resolve','list','export') and ctx<>'ingredients' then raise exception 'barcode_forbidden' using errcode='42501'; end if;
 if (op='export' and ctx<>'ingredients') or (op='list' and ctx not in ('ingredients','purchase')) then raise exception 'barcode_forbidden' using errcode='42501'; end if;

 -- Owner lock serializes unique scope mutations, trial quota, and imports.
 -- Existing workspace wipe takes table locks instead; any conflict rolls back.
 if op not in ('list','export') then perform pg_advisory_xact_lock(hashtextextended('barcode-catalog:'||owner::text,0)); end if;
 if op='linkBatch' then
  -- Same confirmed draft, one transaction: exact reference and physical unit
  -- checks, private provider scope, no stock/cost writes, no partial trial quota.
  batch_id:=(p_request->>'operationId')::uuid;
  if batch_id is null or jsonb_typeof(p_request->'lines') is distinct from 'array' or jsonb_array_length(p_request->'lines') not between 1 and 500 then raise exception 'barcode_invalid_request'; end if;
  for batch_line,n in select value,ordinality::int from jsonb_array_elements(p_request->'lines') with ordinality loop
   if jsonb_typeof(batch_line) is distinct from 'object' or batch_line-array['identity','ingredientId','presentationId','createPresentation','providerId']::text[]<>'{}'::jsonb then raise exception 'barcode_invalid_request'; end if;
   ing:=batch_line->>'ingredientId'; requested_presentation:=(batch_line->>'presentationId')::uuid;
   requested_pack:=batch_line->'createPresentation'; requested_provider:=(batch_line->>'providerId')::uuid;
   ident:=batch_line->'identity';
   select data into physical from public.ingredients x where x.id=ing and x.owner_id=owner and x.business_id is not distinct from b;
   if not found then raise exception 'barcode_invalid_target'; end if;
   result:=barcode_catalog(jsonb_build_object('op','resolve','businessId',b,'context','ingredients','identity',ident));
   if result->>'status'='limit' then raise exception 'barcode_trial_limit'; end if;
   if result->>'status' not in ('matched','unknown') then raise exception 'barcode_conflict'; end if;
   if result->>'status'='matched' and result->'matches'->0->>'ingredientId' is distinct from ing then raise exception 'barcode_conflict'; end if;
   if requested_pack is not null and jsonb_typeof(requested_pack)<>'null' then
    if requested_presentation is not null or jsonb_typeof(requested_pack) is distinct from 'object' or requested_pack-array['label','unit','content']::text[]<>'{}'::jsonb then raise exception 'barcode_invalid_presentation'; end if;
    stored_content:=case when jsonb_typeof(physical->'originalNetContent')='number' and (physical->>'originalNetContent')::numeric<>0 then (physical->>'originalNetContent')::numeric
    when jsonb_typeof(physical->'pricing'->'netContent')='number' then (physical->'pricing'->>'netContent')::numeric else null end;
    if stored_content is null or stored_content<=0 or requested_pack->>'label' is null or
      requested_pack->>'label' is distinct from physical->>'presentation' or requested_pack->>'unit' is distinct from physical->>'unit' or
      (requested_pack->>'content')::numeric is distinct from stored_content then raise exception 'barcode_conflict'; end if;
    -- On retry, prefer the existing exact alias presentation, never a new
    -- duplicate that might have been created by another user in the meantime.
    if result->>'status'='matched' then
      requested_presentation:=(result->'matches'->0->>'presentationId')::uuid;
      if requested_presentation is null or not exists(select 1 from public.barcode_presentations x
       where x.id=requested_presentation and x.owner_id=owner and x.business_id is not distinct from b and x.ingredient_id=ing and x.archived_at is null
       and x.label=requested_pack->>'label' and x.unit=requested_pack->>'unit' and x.content=stored_content) then raise exception 'barcode_conflict'; end if;
    else
      select x.id into requested_presentation from public.barcode_presentations x
      where x.owner_id=owner and x.business_id is not distinct from b and x.ingredient_id=ing and x.archived_at is null
        and x.label=requested_pack->>'label' and x.unit=requested_pack->>'unit' and x.content=stored_content order by x.id limit 1;
    end if;
    if requested_presentation is null then
      requested_presentation:=md5(owner::text||':'||coalesce(b,'main')||':'||batch_id::text||':'||n::text)::uuid;
      r:=barcode_catalog(jsonb_build_object('op','createPresentation','businessId',b,'context','ingredients','ingredientId',ing,'operationId',requested_presentation,'label',requested_pack->>'label','unit',requested_pack->>'unit','content',stored_content));
      if r->>'status'<>'saved' or r->>'archived'='true' then raise exception 'barcode_conflict'; end if;
    end if;
   end if;
   if result->>'status'='unknown' then
     result:=barcode_catalog(jsonb_build_object('op','link','businessId',b,'context','ingredients','identity',ident,'ingredientId',ing,'presentationId',requested_presentation));
     if result->>'status'<>'saved' then raise exception 'barcode_conflict'; end if;
     result:=barcode_catalog(jsonb_build_object('op','resolve','businessId',b,'context','ingredients','identity',ident));
   end if;
   if result->>'status'='limit' then raise exception 'barcode_trial_limit'; end if;
   match_row:=result->'matches'->0;
   if result->>'status'<>'matched' or jsonb_array_length(result->'matches')<>1 or match_row->>'ingredientId' is distinct from ing or
       match_row->>'presentationId' is distinct from requested_presentation::text then raise exception 'barcode_conflict'; end if;
   if requested_provider is not null then
     perform barcode_catalog(jsonb_build_object('op','associateProvider','businessId',b,'context','ingredients','ingredientId',ing,'providerId',requested_provider));
   end if;
   batch_count:=batch_count+1;
  end loop;
  return jsonb_build_object('status','confirmed','count',batch_count);
 end if;
 if op='import' then
  if membership then raise exception 'barcode_forbidden' using errcode='42501'; end if;
  return jsonb_build_object('status','imported','count',barcode_import_snapshot(owner,b,p_request->'snapshot'));
 end if;
 if op='export' and p_request->>'table' is not null then
  k:=case p_request->>'table' when 'providers' then 'barcode_providers' when 'presentations' then 'barcode_presentations' when 'aliases' then 'barcode_aliases' when 'associations' then 'barcode_ingredient_providers' else null end;
  if k is null then raise exception 'barcode_invalid_request'; end if;
  row_id:=(p_request->>'after')::uuid;
  execute format('select coalesce(jsonb_agg(to_jsonb(x)-''owner_id''-''business_id'' order by x.id),''[]'') from (select * from public.%I where owner_id=$1 and business_id is not distinct from $2 and ($3 is null or id>$3) order by id limit 500)x',k)
  into export_data using owner,b,row_id;
  return jsonb_build_object('rows',export_data,'next',case when jsonb_array_length(export_data)=500 then export_data->499->>'id' else null end);
 end if;
 if op='list' and (ctx='purchase' or p_request->>'providersOnly'='true') then
  return jsonb_build_object('providers',coalesce((select jsonb_agg(to_jsonb(x)-'owner_id'-'business_id' order by x.id) from public.barcode_providers x where x.owner_id=owner and x.business_id is not distinct from b and x.archived_at is null),'[]'),'presentations','[]'::jsonb,'aliases','[]'::jsonb,'associations','[]'::jsonb,'businessId',b,'version',1);
 end if;
 if op in ('list','export') then
  ing:=p_request->>'ingredientId';
  select jsonb_build_object('providers',coalesce((select jsonb_agg(to_jsonb(x)-'owner_id'-'business_id' order by x.id) from public.barcode_providers x where x.owner_id=owner and x.business_id is not distinct from b),'[]'),
   'presentations',coalesce((select jsonb_agg(to_jsonb(x)-'owner_id'-'business_id' order by x.id) from public.barcode_presentations x where x.owner_id=owner and x.business_id is not distinct from b and (ing is null or x.ingredient_key=ing)),'[]'),
   'aliases',coalesce((select jsonb_agg(to_jsonb(x)-'owner_id'-'business_id' order by x.id) from public.barcode_aliases x where x.owner_id=owner and x.business_id is not distinct from b and (ing is null or (x.entity_type='ingredient' and x.entity_key=ing)) and (not membership or x.entity_type='ingredient' or (x.entity_type='product' and pos_member_has_part(b,'pos.orders')) or (x.entity_type='recipe' and has_feature_access(b,'recipes')))),'[]'),
   'associations',coalesce((select jsonb_agg(to_jsonb(x)-'owner_id'-'business_id' order by x.id) from public.barcode_ingredient_providers x where x.owner_id=owner and x.business_id is not distinct from b and (ing is null or x.ingredient_id=ing)),'[]'),
   'businessId',b,'version',1) into export_data;
  if octet_length(export_data::text)>3800000 then raise exception 'barcode_invalid_export_page'; end if;
  return export_data;
 end if;
 if op in ('resolve','link') then
  ident:=p_request->'identity'; i_kind:=ident->>'kind'; i_code:=ident->>'canonical';
  if i_kind is null or i_kind not in ('gtin','internal','private') or i_code is null or octet_length(i_code) not between 1 and 128 or i_code~'[[:cntrl:]]' then raise exception 'barcode_invalid_identity'; end if;
  if i_kind='gtin' and (not barcode_valid_gtin(i_code) or barcode_gtin_scope(i_code)<>'global') then raise exception 'barcode_invalid_identity'; end if;
  if i_kind='internal' and i_code!~'^GM-[IPRL]-[A-Z2-7]{26}$' then raise exception 'barcode_invalid_identity'; end if;
  if i_kind='private' then
   if i_code!~'^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$' or i_code like '%//%' or upper(i_code) like 'GM-%' or
     (barcode_valid_gtin(i_code) and barcode_gtin_scope(i_code)='coupon') then raise exception 'barcode_invalid_identity'; end if;
   provider:=(ident->>'providerId')::uuid; v_market:=ident->>'market';
   if provider is null or v_market is null or v_market!~'^[A-Z]{2}$' or not exists(select 1 from public.barcode_providers x where x.id=provider and x.owner_id=owner and x.business_id is not distinct from b and (op='resolve' or x.archived_at is null)) then raise exception 'barcode_invalid_identity'; end if;
  elsif ident->>'providerId' is not null or ident->>'market' is not null then raise exception 'barcode_invalid_identity'; end if;
 end if;
 if op='resolve' then
  select * into a from public.barcode_aliases x where x.owner_id=owner and x.business_id is not distinct from b and x.kind=i_kind and x.canonical=i_code and x.provider_id is not distinct from provider and x.market is not distinct from v_market;
  if not found then return jsonb_build_object('status','unknown','matches','[]'::jsonb); end if;
  -- A recipe/product cannot be mistaken for an ingredient in a receiving/count session, and
  -- a raw ingredient is not a sellable product by itself. Return exact identity only.
  if (ctx in ('inventory','purchase') and a.entity_type<>'ingredient') or (ctx='ingredients' and membership and ((a.entity_type='product' and not pos_member_has_part(b,'pos.orders')) or (a.entity_type='recipe' and not has_feature_access(b,'recipes')))) then
   return jsonb_build_object('status','unknown','matches','[]'::jsonb);
  end if;
  archived:=a.archived_at is not null;
  if a.entity_type='ingredient' then
   select x.name,x.data->>'unit' into v_label,ing_unit from public.ingredients x where x.id=a.ingredient_id and x.owner_id=owner and x.business_id is not distinct from b;
  elsif a.entity_type='product' then
   select x.name into v_label from public.products x where x.id=a.product_id and x.owner_id=owner and x.business_id is not distinct from b;
  else
   select x.name into v_label from public.recipes x where x.id=a.recipe_id and x.owner_id=owner and x.business_id is not distinct from b and (ctx not in ('sales','pos') or (not x.is_sub_recipe and x.classification<>'Sub Receta / produccion (Mise en place)'));
  end if;
  archived:=archived or v_label is null;
  if barcode_unit_dimension(ing_unit) is null then ing_unit:=null; end if;
  if a.presentation_id is not null then
   select * into p from public.barcode_presentations x where x.id=a.presentation_id and x.owner_id=owner and x.business_id is not distinct from b and x.ingredient_key=a.entity_key;
   archived:=archived or not found or p.archived_at is not null;
  end if;
  if a.provider_id is not null then archived:=archived or exists(select 1 from public.barcode_providers x where x.id=a.provider_id and x.archived_at is not null); end if;
  if tier=0 and not archived then
   if not exists(select 1 from public.barcode_trial_usage x where x.owner_id=owner and x.entity_type=a.entity_type and x.entity_key=a.entity_key) then
    select count(*) into remaining from public.barcode_trial_usage x where x.owner_id=owner;
    if remaining>=10 then return jsonb_build_object('status','limit','matches','[]'::jsonb,'remaining',0); end if;
    insert into public.barcode_trial_usage(owner_id,entity_type,entity_key) values(owner,a.entity_type,a.entity_key) on conflict do nothing;
   end if;
  end if;
  if ctx in ('sales','pos') and a.entity_type='ingredient' and not archived then
   select coalesce(jsonb_agg(jsonb_build_object('aliasId',a.id,'label',x.name,'ingredientId',a.ingredient_id,'productId',x.id,'recipeId',null,'presentationId',a.presentation_id,'unit','unidad','content',null,'ingredientUnit','unidad','archived',false,'kind',a.kind,'canonical',a.canonical,'requiresQuantity',true) order by x.id),'[]') into matches
   from public.products x where x.owner_id=owner and x.business_id is not distinct from b and x.data->>'kind'='purchased' and x.data->>'ingredientId'=a.ingredient_id;
   return jsonb_build_object('status',case jsonb_array_length(matches) when 0 then 'unknown' when 1 then 'matched' else 'ambiguous' end,'matches',matches);
  end if;
  matches:=jsonb_build_array(jsonb_build_object('aliasId',a.id,'label',coalesce(v_label,a.canonical),'ingredientId',a.ingredient_id,'productId',a.product_id,'recipeId',a.recipe_id,'presentationId',a.presentation_id,'unit',coalesce(p.unit,ing_unit,case when a.entity_type<>'ingredient' then 'unidad' end),'content',case when (i_kind='gtin' and left(i_code,1)='9') or (i_kind='private' and barcode_valid_gtin(i_code) and barcode_gtin_scope(i_code)='restricted') then null else p.content end,'ingredientUnit',coalesce(ing_unit,case when a.entity_type<>'ingredient' then 'unidad' end),'requiresQuantity',p.content is null or (p.unit is not null and barcode_unit_dimension(p.unit) is distinct from barcode_unit_dimension(ing_unit)) or (i_kind='gtin' and left(i_code,1)='9') or (i_kind='private' and barcode_valid_gtin(i_code) and barcode_gtin_scope(i_code)='restricted'),'archived',archived,'kind',a.kind,'canonical',a.canonical));
  return jsonb_build_object('status',case when archived then 'archived' else 'matched' end,'matches',matches);
 end if;
 -- Every catalog mutation below requires actual recipe/product/ingredient
 -- scope and the existing module's write permission. Owner is unrestricted by
 -- plan for manual ingredient associations (Foodie trial counts scan resolution).
 ing:=p_request->>'ingredientId'; prod:=p_request->>'productId'; rec:=p_request->>'recipeId';
 if op in ('link','ensureInternal','createPresentation','associateProvider') then
  if num_nonnulls(ing,prod,rec)<>1 then raise exception 'barcode_invalid_target'; end if;
  if ing is not null and exists(select 1 from public.ingredients x where x.id=ing and x.owner_id=owner and x.business_id is not distinct from b) then target_type:='ingredient';target_key:=ing;
  elsif prod is not null and tier>=2 and (not membership or pos_member_has_part(b,'pos.orders')) and exists(select 1 from public.products x where x.id=prod and x.owner_id=owner and x.business_id is not distinct from b) then target_type:='product';target_key:=prod;
  elsif rec is not null and (not membership or has_feature_access(b,'recipes')) and exists(select 1 from public.recipes x where x.id=rec and x.owner_id=owner and x.business_id is not distinct from b) then target_type:='recipe';target_key:=rec;
  else raise exception 'barcode_invalid_target'; end if;
 end if;
 if op='createProvider' then
  row_id:=(p_request->>'operationId')::uuid; v_name:=btrim(p_request->>'name');
  if row_id is null or v_name is null or length(v_name) not between 1 and 200 or v_name~'[[:cntrl:]]' then raise exception 'barcode_invalid_provider'; end if;
  insert into public.barcode_providers(id,owner_id,business_id,name) values(row_id,owner,b,v_name) on conflict(id) do nothing;
  select * into pvd from public.barcode_providers x where x.id=row_id and x.owner_id=owner and x.business_id is not distinct from b and x.name=v_name;
  if not found then raise exception 'barcode_conflict'; end if;
  return jsonb_build_object('status','saved','id',pvd.id,'archived',pvd.archived_at is not null);
 elsif op='createPresentation' then
  if target_type<>'ingredient' then raise exception 'barcode_invalid_target'; end if;
  row_id:=(p_request->>'operationId')::uuid; v_label:=btrim(p_request->>'label'); v_unit:=p_request->>'unit'; v_content:=(p_request->>'content')::numeric;
  if row_id is null or barcode_unit_dimension(v_unit) is distinct from (select barcode_unit_dimension(x.data->>'unit') from public.ingredients x where x.id=ing and x.owner_id=owner and x.business_id is not distinct from b) or v_label is null or length(v_label) not between 1 and 200 or v_label~'[[:cntrl:]]' or v_unit is null or v_content is null or v_content<=0 or v_content>1000000000 then raise exception 'barcode_invalid_presentation'; end if;
  insert into public.barcode_presentations(id,owner_id,business_id,ingredient_id,ingredient_key,label,unit,content) values(row_id,owner,b,ing,ing,v_label,v_unit,v_content) on conflict(id) do nothing;
  select * into p from public.barcode_presentations x where x.id=row_id and x.owner_id=owner and x.business_id is not distinct from b and x.ingredient_key=ing and x.label=v_label and x.unit=v_unit and x.content=v_content;
  if not found then raise exception 'barcode_conflict'; end if;
  return jsonb_build_object('status','saved','id',p.id,'archived',p.archived_at is not null);
 elsif op='associateProvider' then
  if target_type<>'ingredient' then raise exception 'barcode_invalid_target'; end if;
  provider:=(p_request->>'providerId')::uuid;
  if provider is null or not exists(select 1 from public.barcode_providers x where x.id=provider and x.owner_id=owner and x.business_id is not distinct from b and x.archived_at is null) then raise exception 'barcode_invalid_provider'; end if;
  insert into public.barcode_ingredient_providers(owner_id,business_id,ingredient_id,provider_id) values(owner,b,ing,provider) on conflict(ingredient_id,provider_id) do nothing;
  select id into existing_id from public.barcode_ingredient_providers x where x.owner_id=owner and x.business_id is not distinct from b and x.ingredient_id=ing and x.provider_id=provider;
  return jsonb_build_object('status','saved','id',existing_id);
 elsif op in ('link','ensureInternal') then
  pres:=(p_request->>'presentationId')::uuid;
  if pres is not null and i_kind='gtin' and left(i_code,1)='9' then raise exception 'barcode_invalid_presentation'; end if;
  if pres is not null and (target_type<>'ingredient' or not exists(select 1 from public.barcode_presentations x where x.id=pres and x.owner_id=owner and x.business_id is not distinct from b and x.ingredient_id=ing and x.archived_at is null)) then raise exception 'barcode_invalid_presentation'; end if;
  if op='ensureInternal' then
   if pres is not null then raise exception 'barcode_invalid_presentation'; end if;
   select * into a from public.barcode_aliases x where x.owner_id=owner and x.business_id is not distinct from b and x.kind='internal' and x.entity_type=target_type and x.entity_key=target_key;
   if found then return jsonb_build_object('status',case when a.archived_at is null then 'saved' else 'archived' end,'id',a.id,'canonical',a.canonical); end if;
   i_kind:='internal'; i_code:='GM-'||case target_type when 'ingredient' then 'I' when 'product' then 'P' else 'R' end||'-'||barcode_internal_token();
  elsif i_kind='internal' then
   -- Internal aliases are server-created only, never raw imported QR text or user-chosen tokens.
   raise exception 'barcode_invalid_identity';
  end if;
  select * into a from public.barcode_aliases x where x.owner_id=owner and x.business_id is not distinct from b and x.kind=i_kind and x.canonical=i_code and x.provider_id is not distinct from provider and x.market is not distinct from v_market;
  if found then
   if a.entity_type<>target_type or a.entity_key<>target_key or a.presentation_id is distinct from pres then raise exception 'barcode_conflict'; end if;
   return jsonb_build_object('status',case when a.archived_at is null then 'saved' else 'archived' end,'id',a.id,'canonical',a.canonical);
  end if;
  insert into public.barcode_aliases(owner_id,business_id,entity_type,entity_key,ingredient_id,product_id,recipe_id,presentation_id,presentation_key,kind,canonical,provider_id,provider_key,market)
   values(owner,b,target_type,target_key,ing,prod,rec,pres,pres,i_kind,i_code,provider,provider,v_market) returning * into a;
  return jsonb_build_object('status','saved','id',a.id,'canonical',a.canonical);
 elsif op in ('archiveAlias','archivePresentation','archiveProvider') then
  row_id:=(p_request->>'id')::uuid;
  if op='archiveAlias' then update public.barcode_aliases x set archived_at=coalesce(x.archived_at,now()) where x.id=row_id and x.owner_id=owner and x.business_id is not distinct from b and (not membership or x.entity_type='ingredient' or (x.entity_type='product' and pos_member_has_part(b,'pos.orders')) or (x.entity_type='recipe' and has_feature_access(b,'recipes')));
  elsif op='archivePresentation' then update public.barcode_presentations x set archived_at=coalesce(x.archived_at,now()) where x.id=row_id and x.owner_id=owner and x.business_id is not distinct from b;
  else update public.barcode_providers x set archived_at=coalesce(x.archived_at,now()) where x.id=row_id and x.owner_id=owner and x.business_id is not distinct from b; end if;
  if not found then raise exception 'barcode_invalid_target'; end if;
  return jsonb_build_object('status','archived','id',row_id);
 end if;
 raise exception 'barcode_invalid_request';
end $$;
revoke all on function public.barcode_catalog(jsonb) from public,anon;
grant execute on function public.barcode_catalog(jsonb) to authenticated;

-- New FK-dependent workspace rows participate in verified wipe/restore. Old
-- snapshots made before 0070 have none of these tables: normalize only their
-- missing keys to empty arrays, not missing pre-existing table data.
create or replace function public.workspace_recovery_tables() returns text[]
language sql immutable set search_path=public,pg_temp as $$
 select array['businesses','business_members','business_invites','ingredients','recipes','recipes_trash','inventory_items','inventory_snapshots','menus','purchase_orders','invoices','sales_imports','pos_column_mappings','dish_name_mappings','pos_data','products','inventory_count_sheets','live_service_cards','recipe_drafts','activity_log','barcode_providers','barcode_presentations','barcode_aliases','barcode_ingredient_providers']::text[];
$$;
create or replace function public.workspace_recovery_insert(p_account uuid,p_payload jsonb) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare t text; cur jsonb; expected jsonb:=p_payload;
begin
 foreach t in array array['barcode_providers','barcode_presentations','barcode_aliases','barcode_ingredient_providers'] loop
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
grant select,insert,update,delete on public.barcode_providers,public.barcode_presentations,public.barcode_aliases,public.barcode_ingredient_providers to service_role;
revoke all on public.barcode_trial_usage from service_role;
