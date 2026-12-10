-- docs/381 — Costos protegidos en el servidor (sigue a docs/304 y a la auditoría de docs/380).
--
-- Hasta aquí, un invitado del equipo SIN «Ver costos, márgenes y precios de compra» (parte
-- 'info.costs', lib/team-parts.ts) no los veía en pantalla, pero las políticas de lectura
-- (is_business_member, 0005/0009) le entregaban la fila completa: precios de compra, costos de
-- receta, costo de cada venta y gastos del negocio viajaban a su navegador.
--
-- Ahora ese invitado no puede leer ni escribir directo esas tablas: lo hace por la ruta
-- /api/team/data, que le entrega los datos con los costos en 0 y, al guardar, conserva los
-- costos que había y pone el de cada venta nueva (decisión del dueño, docs/381).
--
-- Quién ve costos (la misma regla que memberSeesCosts en lib/team-parts.ts):
--   * el dueño del negocio, siempre;
--   * un invitado de antes de las partes (sin la marca 'parts_v1', lo conserva todo);
--   * un invitado con 'info.costs';
--   * un invitado con un módulo que necesita precios: inventario, órdenes de compra, reportes
--     (panorama o finanzas) o merma («esos módulos dan costos», decisión del dueño).
--
-- Orden para correrla: PRIMERO subir el código (la app ya sabe usar la ruta y, si esta
-- función todavía no existe, sigue como antes); DESPUÉS correr esta migración.
-- Idempotente: se puede correr más de una vez.

create or replace function public.member_sees_costs(target_business_id text)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select case
    when target_business_id is null then true
    when is_business_owner(target_business_id) then true
    -- Quien no es del negocio (o un negocio bloqueado, 0037): no hay nada que recortar; las
    -- políticas de siempre ya no le dan filas. true = la app lee directo y recibe vacío.
    when not is_business_member(target_business_id) then true
    else (
      not has_feature_access(target_business_id, 'parts_v1')
      or has_feature_access(target_business_id, 'info.costs')
      or has_feature_access(target_business_id, 'inventory')
      or has_feature_access(target_business_id, 'purchase_orders_manual')
      or has_feature_access(target_business_id, 'purchase_orders_auto')
      or has_feature_access(target_business_id, 'stats_panorama')
      or has_feature_access(target_business_id, 'stats_finance')
      or has_feature_access(target_business_id, 'merma')
    )
  end;
$$;

grant execute on function public.member_sees_costs(text) to authenticated;

-- ─── Lectura: solo quien ve costos lee la fila directo ───────────────────────

drop policy if exists "businesses_member_select" on public.businesses;
create policy "businesses_member_select" on public.businesses
  for select using (is_business_member(businesses.id) and member_sees_costs(businesses.id));

do $$
declare
  t text;
begin
  foreach t in array array['ingredients', 'recipes', 'inventory_items', 'inventory_snapshots', 'purchase_orders', 'sales_imports']
  loop
    execute format('drop policy if exists %I on public.%I', t || '_member_select', t);
    execute format(
      'create policy %I on public.%I for select using (is_business_member(%I.business_id) and member_sees_costs(%I.business_id))',
      t || '_member_select', t, t, t
    );
  end loop;
end $$;

-- ─── Escritura: quien no ve costos guarda por /api/team/data ─────────────────
-- (Inventario y órdenes de compra ya exigen su módulo, que da costos: no cambian.)

do $$
declare
  t text;
  feat text;
  check_expr text;
begin
  foreach t in array array['ingredients', 'recipes']
  loop
    feat := t;
    check_expr := format(
      'is_business_member(%I.business_id) and has_feature_access(%I.business_id, %L) and member_sees_costs(%I.business_id)',
      t, t, feat, t
    );
    execute format('drop policy if exists %I on public.%I', t || '_member_write', t);
    execute format('create policy %I on public.%I for insert with check (%s)', t || '_member_write', t, check_expr);
    execute format('drop policy if exists %I on public.%I', t || '_member_update', t);
    execute format('create policy %I on public.%I for update using (%s) with check (%s)', t || '_member_update', t, check_expr, check_expr);
    execute format('drop policy if exists %I on public.%I', t || '_member_delete', t);
    execute format('create policy %I on public.%I for delete using (%s)', t || '_member_delete', t, check_expr);
  end loop;
end $$;

drop policy if exists "sales_imports_member_write" on public.sales_imports;
create policy "sales_imports_member_write" on public.sales_imports
  for insert with check (
    is_business_member(sales_imports.business_id)
    and member_sees_costs(sales_imports.business_id)
    and (
      has_feature_access(sales_imports.business_id, 'stats_finance')
      or has_feature_access(sales_imports.business_id, 'manual_sales')
      or has_feature_access(sales_imports.business_id, 'invoices')
    )
  );

drop policy if exists "sales_imports_member_update" on public.sales_imports;
create policy "sales_imports_member_update" on public.sales_imports
  for update
  using (
    is_business_member(sales_imports.business_id)
    and member_sees_costs(sales_imports.business_id)
    and (
      has_feature_access(sales_imports.business_id, 'stats_finance')
      or has_feature_access(sales_imports.business_id, 'manual_sales')
      or has_feature_access(sales_imports.business_id, 'invoices')
    )
  )
  with check (
    is_business_member(sales_imports.business_id)
    and member_sees_costs(sales_imports.business_id)
    and (
      has_feature_access(sales_imports.business_id, 'stats_finance')
      or has_feature_access(sales_imports.business_id, 'manual_sales')
      or has_feature_access(sales_imports.business_id, 'invoices')
    )
  );

drop policy if exists "sales_imports_member_delete" on public.sales_imports;
create policy "sales_imports_member_delete" on public.sales_imports
  for delete using (
    is_business_member(sales_imports.business_id)
    and member_sees_costs(sales_imports.business_id)
    and (
      has_feature_access(sales_imports.business_id, 'stats_finance')
      or has_feature_access(sales_imports.business_id, 'manual_sales')
      or has_feature_access(sales_imports.business_id, 'invoices')
    )
  );

-- ---------------------------------------------------------------------------------------
-- Historial (activity_log): la notificación «margen sube» guarda márgenes (de qué % a qué
-- %). Quien no ve costos no la recibe. El resto del historial no lleva costos («subió el
-- precio» lleva precios de venta, que se ven siempre). Igual que 0017, más esa condición.
-- ---------------------------------------------------------------------------------------
drop policy if exists "activity_log_select" on public.activity_log;
create policy "activity_log_select" on public.activity_log
  for select using (
    (
      business_id is not null
      and (is_business_member(business_id) or is_business_owner(business_id))
      and (action <> 'margin_up' or member_sees_costs(business_id))
    )
    or (business_id is null and user_id = auth.uid())
  );
