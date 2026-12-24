-- Identidad de la lectura + respuesta de reintento. Instalar antes de la ruta v2.
-- La reserva anterior conserva su conteo, pero una llave antigua no se puede reutilizar
-- sin identidad verificada. Las RPC v2 son exclusivamente para service_role.
alter table public.url_import_reservations
  add column if not exists requester_id uuid,
  add column if not exists request_fingerprint text,
  add column if not exists claim_token uuid,
  add column if not exists cached_result jsonb;

create or replace function public.url_import_reserve_v2(
  p_key uuid,
  p_account uuid,
  p_requester uuid,
  p_month text,
  p_fingerprint text,
  p_claim uuid,
  p_limit integer
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  existing public.url_import_reservations%rowtype;
  exists_key boolean;
  used integer;
  pending integer;
begin
  if p_key is null or p_account is null or p_requester is null or p_month is null
     or p_fingerprint is null or length(p_fingerprint) <> 64 or p_claim is null then
    return jsonb_build_object('ok', false, 'reason', 'conflict');
  end if;
  -- Serializa la misma llave incluso cuando dos cuentas intentan usarla; luego, los
  -- importes de la cuenta que paga. El candado de cuenta es el de la migración 0049.
  perform pg_advisory_xact_lock(5512, hashtext(p_key::text));
  perform pg_advisory_xact_lock(hashtext('url_import:' || p_account::text));

  -- La respuesta es solo una caché breve. No se toca el historial de cuota.
  update public.url_import_reservations set cached_result = null
    where account_id = p_account and cached_result is not null
      and committed_at <= now() - interval '1 hour';

  select count(*) into used from public.url_import_reservations
    where account_id = p_account and month = p_month and status = 'committed';

  select * into existing from public.url_import_reservations where id = p_key;
  exists_key := found;
  if exists_key then
    if existing.account_id is distinct from p_account
      or existing.requester_id is distinct from p_requester
      or existing.month is distinct from p_month
      or existing.request_fingerprint is distinct from p_fingerprint then
      -- Nunca divulga datos ni resultados de otra cuenta.
      return jsonb_build_object('ok', false, 'reason', 'conflict');
    end if;
    if existing.status = 'committed' then
      if existing.cached_result is null then
        return jsonb_build_object('ok', false, 'used', used, 'reason', 'conflict');
      end if;
      return jsonb_build_object('ok', false, 'used', used, 'reason', 'done', 'result', existing.cached_result);
    end if;
    if existing.status = 'reserved' and existing.created_at > now() - interval '2 minutes' then
      return jsonb_build_object('ok', false, 'used', used, 'reason', 'busy');
    end if;
  end if;

  select count(*) into pending from public.url_import_reservations
    where account_id = p_account and status = 'reserved' and created_at > now() - interval '2 minutes';
  if pending > 0 then
    return jsonb_build_object('ok', false, 'used', used, 'reason', 'busy');
  end if;
  if p_limit is not null and used >= p_limit then
    return jsonb_build_object('ok', false, 'used', used, 'reason', 'limit');
  end if;

  if exists_key then
    update public.url_import_reservations
      set status = 'reserved', created_at = now(), committed_at = null, claim_token = p_claim, cached_result = null
      where id = p_key;
  else
    insert into public.url_import_reservations (id, account_id, requester_id, month, request_fingerprint, claim_token, status)
      values (p_key, p_account, p_requester, p_month, p_fingerprint, p_claim, 'reserved');
  end if;
  return jsonb_build_object('ok', true, 'used', used, 'reason', null);
end;
$$;

-- Solo puede confirmar la instancia que hizo la reserva, no un proceso antiguo
-- que acabó tarde. Confirma la lectura y la caché en la misma transacción.
create or replace function public.url_import_commit_v2(
  p_key uuid, p_account uuid, p_claim uuid, p_result jsonb
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.url_import_reservations%rowtype;
  used integer;
begin
  perform pg_advisory_xact_lock(5512, hashtext(p_key::text));
  perform pg_advisory_xact_lock(hashtext('url_import:' || p_account::text));
  if p_result is null or jsonb_typeof(p_result) <> 'object' or octet_length(p_result::text) > 4000000 then
    return null;
  end if;
  select * into r from public.url_import_reservations where id = p_key and account_id = p_account and claim_token = p_claim;
  if not found then return null; end if;
  if r.status = 'reserved' and r.created_at > now() - interval '2 minutes' then
    update public.url_import_reservations set status = 'committed', committed_at = now(), cached_result = p_result
      where id = p_key;
  elsif r.status <> 'committed' then
    return null;
  end if;
  select count(*) into used from public.url_import_reservations
    where account_id = r.account_id and month = r.month and status = 'committed';
  return used;
end;
$$;

create or replace function public.url_import_release_v2(
  p_key uuid, p_account uuid, p_claim uuid
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(5512, hashtext(p_key::text));
  perform pg_advisory_xact_lock(hashtext('url_import:' || p_account::text));
  update public.url_import_reservations set status = 'released'
    where id = p_key and account_id = p_account and claim_token = p_claim and status = 'reserved';
end;
$$;

revoke all on function public.url_import_reserve_v2(uuid, uuid, uuid, text, text, uuid, integer) from public, anon, authenticated;
revoke all on function public.url_import_commit_v2(uuid, uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.url_import_release_v2(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.url_import_reserve_v2(uuid, uuid, uuid, text, text, uuid, integer) to service_role;
grant execute on function public.url_import_commit_v2(uuid, uuid, uuid, jsonb) to service_role;
grant execute on function public.url_import_release_v2(uuid, uuid, uuid) to service_role;

-- Rolling deploy / app rollback: the previous Vercel deployment can still call v1.
-- Keep legacy, unbound reservations functional, but never let v1 mutate a v2-bound
-- reservation or reveal its state. Serialize both APIs using v2's lock order (key,
-- then billing account). No reservation/counter is rewritten during installation.
create or replace function public.url_import_reserve(
  p_key uuid, p_account uuid, p_month text, p_limit integer
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  existing public.url_import_reservations%rowtype;
  exists_key boolean;
  used integer;
  pending integer;
begin
  if p_key is null or p_account is null or p_month is null then
    return jsonb_build_object('ok', false, 'reason', 'conflict');
  end if;
  perform pg_advisory_xact_lock(5512, hashtext(p_key::text));
  perform pg_advisory_xact_lock(hashtext('url_import:' || p_account::text));

  select * into existing from public.url_import_reservations where id = p_key;
  exists_key := found;
  if exists_key then
    if existing.account_id is distinct from p_account or existing.month is distinct from p_month
       or existing.requester_id is not null or existing.request_fingerprint is not null
       or existing.claim_token is not null or existing.cached_result is not null then
      return jsonb_build_object('ok', false, 'reason', 'conflict');
    end if;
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
  if pending > 0 then return jsonb_build_object('ok', false, 'used', used, 'reason', 'busy'); end if;
  if p_limit is not null and used >= p_limit then return jsonb_build_object('ok', false, 'used', used, 'reason', 'limit'); end if;

  if exists_key then
    -- Preserve old same-account/month released reservations; never reassign their owner.
    update public.url_import_reservations set status = 'reserved', created_at = now(), committed_at = null
      where id = p_key and requester_id is null and request_fingerprint is null and claim_token is null and cached_result is null;
    if not found then return jsonb_build_object('ok', false, 'reason', 'conflict'); end if;
  else
    insert into public.url_import_reservations (id, account_id, month, status)
      values (p_key, p_account, p_month, 'reserved');
  end if;
  return jsonb_build_object('ok', true, 'used', used, 'reason', null);
end;
$$;

create or replace function public.url_import_commit(p_key uuid) returns integer
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  r public.url_import_reservations%rowtype;
  used integer;
begin
  if p_key is null then return null; end if;
  perform pg_advisory_xact_lock(5512, hashtext(p_key::text));
  select * into r from public.url_import_reservations where id = p_key;
  if not found or r.requester_id is not null or r.request_fingerprint is not null
     or r.claim_token is not null or r.cached_result is not null then return null; end if;
  perform pg_advisory_xact_lock(hashtext('url_import:' || r.account_id::text));
  update public.url_import_reservations set status = 'committed', committed_at = now()
    where id = p_key and status = 'reserved' and requester_id is null and request_fingerprint is null and claim_token is null and cached_result is null;
  select count(*) into used from public.url_import_reservations
    where account_id = r.account_id and month = r.month and status = 'committed';
  return used;
end;
$$;

create or replace function public.url_import_release(p_key uuid) returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare r public.url_import_reservations%rowtype;
begin
  if p_key is null then return; end if;
  perform pg_advisory_xact_lock(5512, hashtext(p_key::text));
  select * into r from public.url_import_reservations where id = p_key;
  if not found or r.requester_id is not null or r.request_fingerprint is not null
     or r.claim_token is not null or r.cached_result is not null then return; end if;
  perform pg_advisory_xact_lock(hashtext('url_import:' || r.account_id::text));
  update public.url_import_reservations set status = 'released'
    where id = p_key and status = 'reserved' and requester_id is null and request_fingerprint is null and claim_token is null and cached_result is null;
end;
$$;

-- Explicitly retain the same restricted execution grants (no client-callable RPCs).
revoke all on function public.url_import_reserve(uuid, uuid, text, integer),public.url_import_commit(uuid),public.url_import_release(uuid) from public, anon, authenticated;
grant execute on function public.url_import_reserve(uuid, uuid, text, integer),public.url_import_commit(uuid),public.url_import_release(uuid) to service_role;
