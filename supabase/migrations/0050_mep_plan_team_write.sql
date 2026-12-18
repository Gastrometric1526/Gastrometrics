-- GastroMetrics — el equipo con la función «MEP» organiza la Mise en Place (docs/431).
-- El plan (qué se prepara cada día, en qué estación y lo agregado) vive en pos_data con id
-- '<negocio>::mep'. Leerlo ya lo puede todo el equipo (0039/0046); cambiarlo pedía la función
-- 'pos', que un cocinero no suele tener. Esto permite cambiar SOLO esa fila con la función 'mep'.
-- El dueño no cambia (pos_data_owner_all). Sin esta migración, solo él (o quien tenga POS)
-- organiza; los demás lo ven.
--
-- Cómo aplicar: pegar completo en el SQL Editor de Supabase y correr. Re-corrible.

drop policy if exists "pos_data_mep_insert" on public.pos_data;
create policy "pos_data_mep_insert" on public.pos_data
  for insert with check (
    pos_data.business_id is not null and pos_data.id = pos_data.business_id || '::mep' and pos_data.kind = 'config'
    and is_business_member(pos_data.business_id) and has_feature_access(pos_data.business_id, 'mep')
  );

drop policy if exists "pos_data_mep_update" on public.pos_data;
create policy "pos_data_mep_update" on public.pos_data
  for update
  using (
    pos_data.business_id is not null and pos_data.id = pos_data.business_id || '::mep'
    and is_business_member(pos_data.business_id) and has_feature_access(pos_data.business_id, 'mep')
  )
  with check (
    pos_data.business_id is not null and pos_data.id = pos_data.business_id || '::mep' and pos_data.kind = 'config'
    and is_business_member(pos_data.business_id) and has_feature_access(pos_data.business_id, 'mep')
  );
