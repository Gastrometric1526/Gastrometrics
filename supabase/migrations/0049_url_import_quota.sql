-- docs/398: cuota mensual de recetas importadas desde un enlace, por cuenta que paga.
-- Topes en lib/plans.ts (URL_IMPORT_MONTHLY_LIMIT): Foodie 3, Home Cook 5, Chef de Partie 10,
-- Sous Chef y Chef Ejecutivo sin límite. Solo cuentan las lecturas que salieron bien.
--
-- Cada lectura reserva un lugar ANTES de bajar la página (url_import_reserve) y al terminar lo
-- confirma (url_import_commit, solo si se leyó una receta) o lo suelta (url_import_release).
-- La reserva es atómica (candado por cuenta), así que dos pestañas no pasan el tope ni gastan dos
-- veces, y la llave de cada lectura la hace de una sola vez (repetirla no vuelve a contar).
-- Una reserva sin confirmar a los 2 minutos ya no ocupa lugar (la función murió a mitad).
-- Solo el servidor (service role) la usa: RLS activo y sin políticas.

create table if not exists public.url_import_reservations (
  id uuid primary key,
  account_id uuid not null references auth.users(id) on delete cascade,
  month text not null,
  status text not null default 'reserved' check (status in ('reserved', 'committed', 'released')),
  created_at timestamptz not null default now(),
  committed_at timestamptz
);

create index if not exists url_import_reservations_account_month on public.url_import_reservations (account_id, month, status);

alter table public.url_import_reservations enable row level security;

-- Reserva un lugar. p_limit null = sin límite (igual se registra, para medir).
-- Devuelve {ok, used, reason}: reason «limit» (tope del mes), «busy» (otra lectura en curso
-- de la misma cuenta) o «done» (esta llave ya se confirmó: no se vuelve a contar).
create or replace function public.url_import_reserve(
  p_key uuid,
  p_account uuid,
  p_month text,
  p_limit integer
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  existing public.url_import_reservations%rowtype;
  used integer;
  pending integer;
begin
  perform pg_advisory_xact_lock(hashtext('url_import:' || p_account::text));

  select * into existing from public.url_import_reservations where id = p_key;
  if found then
    if existing.status = 'committed' then
      return jsonb_build_object('ok', false, 'reason', 'done');
    end if;
    if existing.status = 'reserved' then
      return jsonb_build_object('ok', true, 'reason', null);
    end if;
  end if;

  select count(*) into used from public.url_import_reservations
    where account_id = p_account and month = p_month and status = 'committed';
  select count(*) into pending from public.url_import_reservations
    where account_id = p_account and status = 'reserved' and created_at > now() - interval '2 minutes';

  if pending > 0 then
    return jsonb_build_object('ok', false, 'used', used, 'reason', 'busy');
  end if;
  if p_limit is not null and used >= p_limit then
    return jsonb_build_object('ok', false, 'used', used, 'reason', 'limit');
  end if;

  insert into public.url_import_reservations (id, account_id, month, status)
    values (p_key, p_account, p_month, 'reserved')
    on conflict (id) do update set status = 'reserved', created_at = now(), month = excluded.month, account_id = excluded.account_id;
  return jsonb_build_object('ok', true, 'used', used, 'reason', null);
end;
$$;

-- Confirma (la receta se leyó): ahora sí cuenta. Devuelve las usadas del mes.
create or replace function public.url_import_commit(p_key uuid) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.url_import_reservations%rowtype;
  used integer;
begin
  update public.url_import_reservations set status = 'committed', committed_at = now()
    where id = p_key and status = 'reserved'
    returning * into r;
  if not found then
    select * into r from public.url_import_reservations where id = p_key;
    if not found then return null; end if;
  end if;
  select count(*) into used from public.url_import_reservations
    where account_id = r.account_id and month = r.month and status = 'committed';
  return used;
end;
$$;

-- Suelta el lugar (no se pudo leer): no cuenta.
create or replace function public.url_import_release(p_key uuid) returns void
language sql
security definer
set search_path = public
as $$
  update public.url_import_reservations set status = 'released' where id = p_key and status = 'reserved';
$$;

-- Cuántas lleva este mes (para mostrarlo antes de importar).
create or replace function public.url_import_used(p_account uuid, p_month text) returns integer
language sql
security definer
set search_path = public
as $$
  select count(*)::integer from public.url_import_reservations
    where account_id = p_account and month = p_month and status = 'committed';
$$;

revoke all on function public.url_import_reserve(uuid, uuid, text, integer) from public, anon, authenticated;
revoke all on function public.url_import_commit(uuid) from public, anon, authenticated;
revoke all on function public.url_import_release(uuid) from public, anon, authenticated;
revoke all on function public.url_import_used(uuid, text) from public, anon, authenticated;
grant execute on function public.url_import_reserve(uuid, uuid, text, integer) to service_role;
grant execute on function public.url_import_commit(uuid) to service_role;
grant execute on function public.url_import_release(uuid) to service_role;
grant execute on function public.url_import_used(uuid, text) to service_role;
