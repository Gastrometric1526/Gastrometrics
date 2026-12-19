-- GastroMetrics — productos sin receta (docs/438): producto comprado, servicio y paquete.
-- Mismo patrón que las demás tablas: id/business_id como texto y un blob `data jsonb`.
-- El dueño lee y cambia todo. El equipo con POS, registro de ventas o facturas lee y cambia si
-- ve costos; quien no los ve, los lee por /api/team/data sin el costo (igual que 0044).
-- Sin esta migración la app sigue igual que antes: solo no se pueden crear productos.
--
-- Cómo aplicar: pegar completo en el SQL Editor de Supabase y correr. Re-corrible.

create table if not exists public.products (
  id text primary key,
  business_id text references public.businesses(id) on delete cascade,
  owner_id uuid references auth.users(id) on delete cascade not null,
  name text not null default '',
  updated_at timestamptz not null default now(),
  data jsonb not null default '{}'
);

create index if not exists idx_products_business on public.products(business_id);
create index if not exists idx_products_owner on public.products(owner_id);

alter table public.products enable row level security;

drop policy if exists "products_owner_all" on public.products;
create policy "products_owner_all" on public.products
  for all
  using ((products.business_id is null and auth.uid() = owner_id) or is_business_owner(products.business_id))
  with check ((products.business_id is null and auth.uid() = owner_id) or is_business_owner(products.business_id));

drop policy if exists "products_member_select" on public.products;
create policy "products_member_select" on public.products
  for select using (is_business_member(products.business_id) and member_sees_costs(products.business_id));

drop policy if exists "products_member_write" on public.products;
create policy "products_member_write" on public.products
  for insert with check (
    is_business_member(products.business_id) and member_sees_costs(products.business_id)
    and (has_feature_access(products.business_id, 'pos') or has_feature_access(products.business_id, 'manual_sales') or has_feature_access(products.business_id, 'invoices'))
  );

drop policy if exists "products_member_update" on public.products;
create policy "products_member_update" on public.products
  for update
  using (
    is_business_member(products.business_id) and member_sees_costs(products.business_id)
    and (has_feature_access(products.business_id, 'pos') or has_feature_access(products.business_id, 'manual_sales') or has_feature_access(products.business_id, 'invoices'))
  )
  with check (
    is_business_member(products.business_id) and member_sees_costs(products.business_id)
    and (has_feature_access(products.business_id, 'pos') or has_feature_access(products.business_id, 'manual_sales') or has_feature_access(products.business_id, 'invoices'))
  );

drop policy if exists "products_member_delete" on public.products;
create policy "products_member_delete" on public.products
  for delete using (
    is_business_member(products.business_id) and member_sees_costs(products.business_id)
    and (has_feature_access(products.business_id, 'pos') or has_feature_access(products.business_id, 'manual_sales') or has_feature_access(products.business_id, 'invoices'))
  );

-- Negocio bloqueado por el plan (0037): no se crea ni cambia nada.
drop trigger if exists block_locked_business_write on public.products;
create trigger block_locked_business_write before insert or update on public.products
  for each row execute function public.block_locked_business_write();

-- Lo que escribe el equipo es del dueño del negocio (0048).
drop trigger if exists stamp_business_owner on public.products;
create trigger stamp_business_owner before insert or update on public.products
  for each row execute function public.stamp_business_owner();
