-- Foodie: el espacio personal (business_id NULL) nunca es una fila de businesses.
-- La creación de nuevos negocios con nombre empieza en Home Cook. Conserva los
-- negocios existentes, los accesos y la regla de excedentes de 0037 sin cambio.
-- Re-corrible, no escribe contenido de usuarios. Debe validarse antes de producción.
create or replace function public.guard_named_business_creation()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  actor uuid := auth.uid();
  cap integer;
  used_count bigint;
begin
  -- RLS sigue exigiendo auth.uid() = owner_id para inserciones directas. Las
  -- restauraciones/operaciones administrativas verificadas sin JWT de usuario
  -- conservan su compatibilidad (no se cambian permisos de esas rutas).
  if actor is null then return new; end if;
  if new.owner_id is distinct from actor then
    raise exception using errcode='42501', message='gm_business_creation_owner_required';
  end if;
  -- PostgREST utiliza READ COMMITTED; no admitir una instantánea repetible antigua
  -- que no vería las filas de otro INSERT después de obtener el candado.
  if current_setting('transaction_isolation') = 'repeatable read' then
    raise exception using errcode='40001', message='gm_business_creation_retry';
  end if;
  -- Serializa inserciones del mismo dueño, incluso si llegan por otra pestaña.
  perform pg_advisory_xact_lock(hashtextextended('gm:named-business:' || actor::text,0));
  select case
    when ap.plan_expires_at is not null and ap.plan_expires_at <= clock_timestamp() then 0
    when ap.plan_slug in ('home-cook','chef-de-partie','sous-chef','chef-ejecutivo') then
      case ap.plan_slug when 'chef-ejecutivo' then 5 when 'sous-chef' then 2 else 1 end
        + greatest(coalesce(ap.extra_businesses,0),0)
    else 0 end
  into cap from public.account_plans ap where ap.account_id=actor for share;
  if coalesce(cap,0) <= 0 then
    raise exception using errcode='P0001', message='gm_business_creation_plan_required';
  end if;
  select count(*) into used_count from public.businesses b where b.owner_id=actor;
  if used_count >= cap then
    raise exception using errcode='P0001', message='gm_business_creation_limit_reached';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_named_business_creation() from public, anon, authenticated;
drop trigger if exists guard_named_business_creation on public.businesses;
create trigger guard_named_business_creation before insert on public.businesses
for each row execute function public.guard_named_business_creation();
