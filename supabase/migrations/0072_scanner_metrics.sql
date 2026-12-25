-- Diagnostic aggregate counters only, separate from authoritative business records.
-- No raw barcode/photo/document/price, no user agent or free text. Actor identity
-- exists solely for abuse caps and account deletion; never projected to Admin.
create table if not exists public.scanner_metric_daily (
  day date not null,
  actor_id uuid not null references auth.users(id) on delete cascade,
  scope_key text not null,
  plan text not null check(plan in ('foodie','home-cook','chef-de-partie','sous-chef','chef-ejecutivo')),
  context text not null check(context in ('ingredients','purchases','inventory','sales','pos','receipt')),
  outcome text not null check(outcome in ('started','read','confirmed','rejected','duplicate','cancelled','error')),
  method text not null check(method in ('camera','photo','keyboard','ocr','manual')),
  error_class text not null check(error_class in ('none','permission','decode','unavailable','network','conflict','invalid','unknown')),
  browser text not null check(browser in ('edge','chrome','safari','firefox','other')),
  events integer not null check(events>0 and events<=2000),
  items bigint not null check(items>0),
  duration_ms bigint not null default 0 check(duration_ms>=0),
  timed_events integer not null default 0 check(timed_events>=0 and timed_events<=events),
  primary key(day,actor_id,scope_key,plan,context,outcome,method,error_class,browser)
);
alter table public.scanner_metric_daily enable row level security;
revoke all on public.scanner_metric_daily from public,anon,authenticated,service_role;
create index if not exists scanner_metric_daily_actor on public.scanner_metric_daily(actor_id,day);

create or replace function public.scanner_metric_record(p_business text,p_context text,p_outcome text,p_method text,p_count integer,p_duration integer,p_error text,p_browser text)
returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
declare actor uuid:=auth.uid(); owner uuid; p text; today date:=(now() at time zone 'UTC')::date; scoped text; total integer;
begin
  if actor is null or p_context is null or p_context not in ('ingredients','purchases','inventory','sales','pos','receipt')
  or p_outcome is null or p_outcome not in ('started','read','confirmed','rejected','duplicate','cancelled','error')
  or p_method is null or p_method not in ('camera','photo','keyboard','ocr','manual')
  or p_error is null or p_error not in ('none','permission','decode','unavailable','network','conflict','invalid','unknown')
  or p_browser is null or p_browser not in ('edge','chrome','safari','firefox','other')
  or p_count is null or p_count not between 1 and 1000 or (p_duration is not null and p_duration not between 0 and 600000)
  then return false; end if;
  if p_business is null or p_business='main' then owner:=actor; p_business:=null;
  else
    if length(p_business)>120 or not (is_business_owner(p_business) or is_business_member(p_business)) then return false; end if;
    select owner_id into owner from public.businesses where id=p_business;
  end if;
  if owner is null then return false; end if;
  select plan_slug into p from public.account_plans where account_id=owner and (plan_expires_at is null or plan_expires_at>now());
  if p is null or p not in ('foodie','home-cook','chef-de-partie','sous-chef','chef-ejecutivo') then p:='foodie'; end if;
  -- Internal pseudonymous scope for distinct workspace counts; not an auth token.
  scoped:=md5(owner::text||':'||coalesce(p_business,'main'));
  perform pg_advisory_xact_lock(hashtextextended(actor::text||today::text,0));
  select coalesce(sum(events),0) into total from public.scanner_metric_daily where actor_id=actor and day=today;
  if total>=2000 then return false; end if;
  insert into public.scanner_metric_daily(day,actor_id,scope_key,plan,context,outcome,method,error_class,browser,events,items,duration_ms,timed_events)
  values(today,actor,scoped,p,p_context,p_outcome,p_method,p_error,p_browser,1,p_count,coalesce(p_duration,0),case when p_duration is null then 0 else 1 end)
  on conflict(day,actor_id,scope_key,plan,context,outcome,method,error_class,browser)
  do update set events=scanner_metric_daily.events+1,items=scanner_metric_daily.items+excluded.items,
    duration_ms=scanner_metric_daily.duration_ms+excluded.duration_ms,timed_events=scanner_metric_daily.timed_events+excluded.timed_events;
  return true;
end; $$;
revoke all on function public.scanner_metric_record(text,text,text,text,integer,integer,text,text) from public,anon,authenticated,service_role;
grant execute on function public.scanner_metric_record(text,text,text,text,integer,integer,text,text) to authenticated;

-- Only aggregated dimensions, never join account, product or business content.
-- Cohorts under 3 distinct actors are omitted from breakdowns.
create or replace function public.scanner_metric_summary(p_days integer default 30)
returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
  with rows as (
    select * from public.scanner_metric_daily where day >= (now() at time zone 'UTC')::date - (greatest(1,least(coalesce(p_days,30),90))-1)
  ), breakdown as (
    select 'context' dimension,context label,sum(events) events,sum(items) items,count(distinct actor_id) actors from rows group by context
    union all select 'plan',plan,sum(events),sum(items),count(distinct actor_id) from rows group by plan
    union all select 'outcome',outcome,sum(events),sum(items),count(distinct actor_id) from rows group by outcome
    union all select 'method',method,sum(events),sum(items),count(distinct actor_id) from rows group by method
    union all select 'error',error_class,sum(events),sum(items),count(distinct actor_id) from rows where error_class<>'none' group by error_class
    union all select 'browser',browser,sum(events),sum(items),count(distinct actor_id) from rows group by browser
  )
  select jsonb_build_object('windowDays',greatest(1,least(coalesce(p_days,30),90)),
    'events',coalesce((select sum(events) from rows),0),
    'items',coalesce((select sum(items) from rows where outcome in ('read','confirmed')),0),
    'workspaces',(select count(distinct scope_key) from rows),
    'confirmedWorkspaces',(select count(distinct scope_key) from rows where outcome='confirmed'),
    'readEvents',coalesce((select sum(events) from rows where outcome='read'),0),
    'confirmedEvents',coalesce((select sum(events) from rows where outcome='confirmed'),0),
    'rejectedEvents',coalesce((select sum(events) from rows where outcome='rejected'),0),
    'duplicateEvents',coalesce((select sum(events) from rows where outcome='duplicate'),0),
    'errorEvents',coalesce((select sum(events) from rows where outcome='error'),0),
    'durationAvgMs',(select round(sum(duration_ms)::numeric/nullif(sum(timed_events),0)) from rows),
    'breakdown',coalesce((select jsonb_agg(jsonb_build_object('dimension',dimension,'label',label,'events',events,'items',items) order by dimension,label) from breakdown where actors>=3),'[]'::jsonb));
$$;
revoke all on function public.scanner_metric_summary(integer) from public,anon,authenticated,service_role;
grant execute on function public.scanner_metric_summary(integer) to service_role;
create or replace function public.scanner_metric_prune()
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare n integer;
begin delete from public.scanner_metric_daily where day < (now() at time zone 'UTC')::date-89; get diagnostics n=row_count; return n; end; $$;
revoke all on function public.scanner_metric_prune() from public,anon,authenticated,service_role;
grant execute on function public.scanner_metric_prune() to service_role;
