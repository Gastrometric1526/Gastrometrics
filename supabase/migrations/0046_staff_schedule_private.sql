-- GastroMetrics — el horario del personal es privado (docs/386).
-- El horario vive en pos_data con id '<negocio>::staff' y lleva el pago por hora de cada
-- persona. Con 0039 cualquier persona del equipo lo leía y, con la función 'pos', lo cambiaba,
-- aunque no tuviera «Ver costos» ni la parte «Horario» (docs/304, docs/381).
-- Ahora, para el equipo: leerlo o cambiarlo pide ver costos (member_sees_costs, 0044) o la
-- parte 'pos.schedule'. El dueño no cambia (pos_data_owner_all).
--
-- Cómo aplicar: DESPUÉS de 0044. Pegar completo en el SQL Editor de Supabase y correr. Re-corrible.

create or replace function public.member_reads_staff_row(row_id text, target_business_id text)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select row_id not like '%::staff'
    or member_sees_costs(target_business_id)
    or has_feature_access(target_business_id, 'pos.schedule');
$$;

grant execute on function public.member_reads_staff_row(text, text) to authenticated;

drop policy if exists "pos_data_member_select" on public.pos_data;
create policy "pos_data_member_select" on public.pos_data
  for select using (is_business_member(pos_data.business_id) and member_reads_staff_row(pos_data.id, pos_data.business_id));

drop policy if exists "pos_data_member_write" on public.pos_data;
create policy "pos_data_member_write" on public.pos_data
  for insert with check (
    is_business_member(pos_data.business_id) and has_feature_access(pos_data.business_id, 'pos')
    and member_reads_staff_row(pos_data.id, pos_data.business_id)
  );

drop policy if exists "pos_data_member_update" on public.pos_data;
create policy "pos_data_member_update" on public.pos_data
  for update
  using (
    is_business_member(pos_data.business_id) and has_feature_access(pos_data.business_id, 'pos')
    and member_reads_staff_row(pos_data.id, pos_data.business_id)
  )
  with check (
    is_business_member(pos_data.business_id) and has_feature_access(pos_data.business_id, 'pos')
    and member_reads_staff_row(pos_data.id, pos_data.business_id)
  );

drop policy if exists "pos_data_member_delete" on public.pos_data;
create policy "pos_data_member_delete" on public.pos_data
  for delete using (
    is_business_member(pos_data.business_id) and has_feature_access(pos_data.business_id, 'pos')
    and member_reads_staff_row(pos_data.id, pos_data.business_id)
  );
