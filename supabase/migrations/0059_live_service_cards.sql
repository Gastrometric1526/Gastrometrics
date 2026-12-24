-- Operational service (Sous Chef+). Separate from financial POS rows: no prices,
-- payments, customers or stock writes; a link to an existing order is informational.
-- Additive table, compare-and-set mutations via scoped RPC only. Never invoke at install.
create table if not exists public.live_service_cards (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  business_id text references public.businesses(id) on delete cascade,
  order_id text,
  revision integer not null default 1 check (revision > 0),
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  check (jsonb_typeof(data) = 'object'),
  check (octet_length(data::text) <= 1500000)
);
create unique index if not exists live_service_one_open_order on public.live_service_cards(owner_id,coalesce(business_id,''),order_id) where archived_at is null and order_id is not null;
create index if not exists live_service_scope_active on public.live_service_cards(owner_id,business_id,updated_at desc) where archived_at is null;
alter table public.live_service_cards enable row level security;
revoke all on public.live_service_cards from public,anon,authenticated;
grant select on public.live_service_cards to authenticated;

create or replace function public.live_service_access(b text,o uuid,permission text)
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select auth.uid() is not null and permission in ('read','orders','kitchen')
   and exists(select 1 from account_plans p where p.account_id=o and p.plan_slug in ('sous-chef','chef-ejecutivo') and (p.plan_expires_at is null or p.plan_expires_at>now()))
   and case when b is null then auth.uid()=o
   else exists(select 1 from businesses where id=b and owner_id=o) and not business_is_locked(b) and
      (auth.uid()=o or case permission when 'orders' then pos_member_has_part(b,'pos.orders')
       when 'kitchen' then pos_member_has_part(b,'pos.kitchen')
       else pos_member_has_part(b,'pos.orders') or pos_member_has_part(b,'pos.kitchen') end) end;
$$;
revoke all on function public.live_service_access(text,uuid,text) from public,anon;
grant execute on function public.live_service_access(text,uuid,text) to authenticated;
drop policy if exists live_service_cards_read on public.live_service_cards;
create policy live_service_cards_read on public.live_service_cards for select to authenticated using (live_service_access(business_id,owner_id,'read') and (archived_at is null or auth.uid()=owner_id));

-- Input contract: client cannot supply stage, financial fields, server dates, or
-- actor identifiers. Recipe/menu references are checked against the exact scope.
create or replace function public.live_service_validate_draft(d jsonb,b text,o uuid)
returns void language plpgsql stable security definer set search_path=public,pg_temp as $$
declare t jsonb; covers integer; num integer;
begin
  if d is null or jsonb_typeof(d)<>'object' or d-array['label','mode','covers','date','notes','tickets']<>'{}'::jsonb or
    not (d ?& array['label','mode','covers','date','notes','tickets']) or
    jsonb_typeof(d->'label')<>'string' or length(btrim(d->>'label'))=0 or length(d->>'label')>80 or
    jsonb_typeof(d->'mode')<>'string' or d->>'mode' not in ('restaurant','catering','private') or jsonb_typeof(d->'covers')<>'number' or (d->>'covers') !~ '^[0-9]{1,3}$' or
    (d->>'covers')::integer not between 1 and 200 or jsonb_typeof(d->'date')<>'string' or (d->>'date') !~ '^\d{4}-\d{2}-\d{2}$' or
    to_char((d->>'date')::date,'YYYY-MM-DD')<>d->>'date' or jsonb_typeof(d->'notes')<>'string' or length(d->>'notes')>800 or
    jsonb_typeof(d->'tickets')<>'array' or jsonb_array_length(d->'tickets')>500 then raise exception 'invalid_service_draft' using errcode='22023'; end if;
  covers:=(d->>'covers')::integer;
  if (select count(distinct value->>'id') from jsonb_array_elements(d->'tickets'))<>jsonb_array_length(d->'tickets') then raise exception 'duplicate_service_ticket' using errcode='22023'; end if;
  for t in select value from jsonb_array_elements(d->'tickets') loop
    if jsonb_typeof(t)<>'object' or t-array['id','seat','quantity','course','courseLabel','dish','menuId','menuLabel','recipeId','station','restriction']<>'{}'::jsonb or
      not(t ?& array['id','seat','quantity','course','courseLabel','dish','menuId','menuLabel','recipeId','station','restriction']) or
      jsonb_typeof(t->'id')<>'string' or (t->>'id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or
      jsonb_typeof(t->'seat')<>'number' or (t->>'seat') !~ '^[0-9]{1,3}$' or (t->>'seat')::integer not between 0 and covers or
      jsonb_typeof(t->'quantity')<>'number' or (t->>'quantity') !~ '^[0-9]{1,3}$' or (t->>'quantity')::integer not between 1 and 200 or
      jsonb_typeof(t->'course')<>'number' or (t->>'course') !~ '^[0-9]{1,2}$' or (t->>'course')::integer not between 1 and 99 or
      jsonb_typeof(t->'courseLabel')<>'string' or length(btrim(t->>'courseLabel'))=0 or length(t->>'courseLabel')>80 or
      jsonb_typeof(t->'dish')<>'string' or length(btrim(t->>'dish'))=0 or length(t->>'dish')>160 or
      jsonb_typeof(t->'station')<>'string' or length(t->>'station')>80 or jsonb_typeof(t->'restriction')<>'string' or length(t->>'restriction')>240 or
      jsonb_typeof(t->'menuLabel')<>'string' or length(t->>'menuLabel')>100 or jsonb_typeof(t->'menuId') not in ('string','null') or jsonb_typeof(t->'recipeId') not in ('string','null') or
      (t->>'menuId' is not null and (length(t->>'menuId') not between 1 and 120 or not exists(select 1 from menus m where m.id=t->>'menuId' and m.owner_id=o and m.business_id is not distinct from b))) or
      (t->>'recipeId' is not null and (length(t->>'recipeId') not between 1 and 120 or not exists(select 1 from recipes r where r.id=t->>'recipeId' and r.owner_id=o and r.business_id is not distinct from b))) then
      raise exception 'invalid_service_ticket' using errcode='22023';
    end if;
  end loop;
end;
$$;
revoke all on function public.live_service_validate_draft(jsonb,text,uuid) from public,anon,authenticated,service_role;

create or replace function public.live_service_mutate(p_card_id uuid,p_business text,p_expected_revision integer,p_command jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare actor uuid:=auth.uid(); owner uuid; row public.live_service_cards%rowtype;
  cmd text:=p_command->>'action'; now_at timestamptz:=statement_timestamp(); d jsonb; t jsonb; old_t jsonb;
  tickets jsonb:='[]'; new_data jsonb; target text; fld text; n integer:=0; ord boolean; kit boolean; order_ref text;
  ids jsonb; event jsonb; same_draft boolean;
begin
  if actor is null or p_card_id is null or p_command is null or jsonb_typeof(p_command)<>'object' or octet_length(p_command::text)>400000 then raise exception 'service_forbidden' using errcode='42501'; end if;
  if p_business is null then owner:=actor; else select owner_id into owner from businesses where id=p_business; end if;
  if owner is null or not live_service_access(p_business,owner,'read') then raise exception 'service_forbidden' using errcode='42501'; end if;
  ord:=live_service_access(p_business,owner,'orders'); kit:=live_service_access(p_business,owner,'kitchen');
  if cmd='create' then
    if not ord or p_expected_revision is not null then raise exception 'service_forbidden' using errcode='42501'; end if;
    if p_command-array['action','draft','orderId']<>'{}'::jsonb or not(p_command ?& array['action','draft','orderId']) or jsonb_typeof(p_command->'orderId') not in ('string','null') then raise exception 'invalid_service_command' using errcode='22023'; end if;
    order_ref:=p_command->>'orderId';
    if order_ref is not null and (length(order_ref)>120 or not exists(select 1 from pos_data where id=order_ref and kind='order' and owner_id=owner and business_id is not distinct from p_business)) then raise exception 'invalid_service_order' using errcode='22023'; end if;
    d:=p_command->'draft'; perform live_service_validate_draft(d,p_business,owner);
    for t in select value from jsonb_array_elements(d->'tickets') loop
      tickets:=tickets||jsonb_build_array(t||jsonb_build_object('state','hold','confirmedAt',null,'confirmedBy',null,'events',jsonb_build_array(jsonb_build_object('state','hold','at',now_at,'by',actor))));
    end loop;
    insert into live_service_cards(id,owner_id,business_id,order_id,data,updated_at) values(p_card_id,owner,p_business,order_ref,(d-'tickets')||jsonb_build_object('tickets',tickets,'arrivedAt',null,'seatedAt',null,'departedAt',null),now_at) returning * into row;
    return to_jsonb(row);
  end if;
  select * into row from live_service_cards where id=p_card_id and owner_id=owner and business_id is not distinct from p_business for update;
  if not found or row.archived_at is not null then raise exception 'service_not_found' using errcode='P0002'; end if;
  if p_expected_revision is distinct from row.revision then raise exception 'service_conflict' using errcode='40001'; end if;
  new_data:=row.data;
  if cmd='edit' then
    if not ord then raise exception 'service_forbidden' using errcode='42501'; end if;
    if p_command-array['action','draft']<>'{}'::jsonb then raise exception 'invalid_service_command' using errcode='22023'; end if;
    d:=p_command->'draft'; perform live_service_validate_draft(d,p_business,owner);
    -- Keep all progressed items unchanged. A recall preserves its event trail;
    -- removing a previously called ticket is not permitted. Changing restriction,
    -- dish, seat, station or choice invalidates the kitchen confirmation.
    for old_t in select value from jsonb_array_elements(row.data->'tickets') loop
      if old_t->>'state'<>'hold' then
        if (old_t->>'seat')::int>(d->>'covers')::int or exists(select 1 from jsonb_array_elements(d->'tickets') x where x->>'id'=old_t->>'id') then raise exception 'protected_service_ticket' using errcode='22023'; end if;
        tickets:=tickets||jsonb_build_array(old_t);
      elsif jsonb_array_length(old_t->'events')>1 and not exists(select 1 from jsonb_array_elements(d->'tickets') x where x->>'id'=old_t->>'id') then raise exception 'protected_service_history' using errcode='22023'; end if;
    end loop;
    for t in select value from jsonb_array_elements(d->'tickets') loop
      select value into old_t from jsonb_array_elements(row.data->'tickets') where value->>'id'=t->>'id';
      if found then
        same_draft:=(old_t-array['state','confirmedAt','confirmedBy','events'])=t;
        tickets:=tickets||jsonb_build_array(t||jsonb_build_object('state','hold','events',old_t->'events','confirmedAt',case when same_draft then old_t->'confirmedAt' else 'null'::jsonb end,'confirmedBy',case when same_draft then old_t->'confirmedBy' else 'null'::jsonb end));
      else
        tickets:=tickets||jsonb_build_array(t||jsonb_build_object('state','hold','confirmedAt',null,'confirmedBy',null,'events',jsonb_build_array(jsonb_build_object('state','hold','at',now_at,'by',actor))));
      end if;
    end loop;
    if jsonb_array_length(tickets)>500 then raise exception 'service_ticket_limit' using errcode='22023'; end if;
    new_data:=row.data||(d-'tickets')||jsonb_build_object('tickets',tickets);
  elsif cmd in ('advance','confirm') then
    if p_command-array['action','ids','state']<>'{}'::jsonb or (cmd='confirm' and p_command?'state') then raise exception 'invalid_service_command' using errcode='22023'; end if;
    ids:=p_command->'ids'; target:=p_command->>'state';
    if jsonb_typeof(ids) is distinct from 'array' or jsonb_array_length(ids) not between 1 and 500 or (select count(distinct value) from jsonb_array_elements_text(ids))<>jsonb_array_length(ids) or exists(select 1 from jsonb_array_elements(ids) x where jsonb_typeof(x)<>'string') then raise exception 'invalid_service_ids' using errcode='22023'; end if;
    for t in select value from jsonb_array_elements(row.data->'tickets') loop
      if ids ? (t->>'id') then
        n:=n+1;
        if cmd='confirm' then
          if not kit or t->>'state' not in ('hold','called') or length(btrim(t->>'restriction'))=0 or t->>'confirmedAt' is not null then raise exception 'service_confirmation_denied' using errcode='42501'; end if;
          t:=t||jsonb_build_object('confirmedAt',now_at,'confirmedBy',actor);
        else
          if not coalesce((ord and ((t->>'state'='hold' and target='called') or (t->>'state'='called' and target='hold') or (t->>'state'='sent' and target='delivered'))) or
            (kit and ((t->>'state'='called' and target='fire' and (length(btrim(t->>'restriction'))=0 or t->>'confirmedAt' is not null)) or (t->>'state'='fire' and target='ready') or (t->>'state'='ready' and target='sent'))),false) then raise exception 'service_transition_denied' using errcode='42501'; end if;
          if jsonb_array_length(t->'events')>=30 then raise exception 'service_event_limit' using errcode='22023'; end if;
          event:=jsonb_build_object('state',target,'at',now_at,'by',actor);
          t:=t||jsonb_build_object('state',target,'events',(t->'events')||jsonb_build_array(event));
        end if;
      end if;
      tickets:=tickets||jsonb_build_array(t);
    end loop;
    if n<>jsonb_array_length(ids) then raise exception 'service_ticket_not_found' using errcode='P0002'; end if;
    new_data:=jsonb_set(row.data,'{tickets}',tickets);
  elsif cmd='time' then
    if not ord then raise exception 'service_forbidden' using errcode='42501'; end if;
    if p_command-array['action','field']<>'{}'::jsonb then raise exception 'invalid_service_command' using errcode='22023'; end if;
    fld:=p_command->>'field';
    if fld is null or fld not in ('arrivedAt','seatedAt','departedAt') or row.data->>fld is not null or
      (fld in ('seatedAt','departedAt') and row.data->>'arrivedAt' is null) or (fld='seatedAt' and row.data->>'departedAt' is not null) then raise exception 'service_time_denied' using errcode='22023'; end if;
    new_data:=row.data||jsonb_build_object(fld,now_at);
  elsif cmd='archive' then
    if not ord or row.data->>'departedAt' is null or exists(select 1 from jsonb_array_elements(row.data->'tickets') x where x->>'state'<>'delivered') then raise exception 'service_archive_denied' using errcode='42501'; end if;
    if p_command-'action'<>'{}'::jsonb then raise exception 'invalid_service_command' using errcode='22023'; end if;
    update live_service_cards set archived_at=now_at,updated_at=now_at,revision=revision+1 where id=p_card_id returning * into row;
    return to_jsonb(row);
  else raise exception 'invalid_service_command' using errcode='22023';
  end if;
  update live_service_cards set data=new_data,updated_at=now_at,revision=revision+1 where id=p_card_id returning * into row;
  return to_jsonb(row);
end;
$$;
revoke all on function public.live_service_mutate(uuid,text,integer,jsonb) from public,anon;
grant execute on function public.live_service_mutate(uuid,text,integer,jsonb) to authenticated;

-- A denied/expired scope must not be indistinguishable from an empty service.
create or replace function public.live_service_list(p_business text)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare o uuid; result jsonb;
begin
  if p_business is null then o:=auth.uid(); else select owner_id into o from businesses where id=p_business; end if;
  if o is null or not live_service_access(p_business,o,'read') then raise exception 'service_forbidden' using errcode='42501'; end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.updated_at desc,x.id),'[]'::jsonb) into result from (
    select id,order_id,revision,data,updated_at,archived_at from live_service_cards where owner_id=o and business_id is not distinct from p_business and archived_at is null order by updated_at desc,id limit 201
  ) x;
  if jsonb_array_length(result)>200 then raise exception 'service_scope_limit' using errcode='22023'; end if;
  return result;
end;
$$;
revoke all on function public.live_service_list(text) from public,anon;
grant execute on function public.live_service_list(text) to authenticated;
