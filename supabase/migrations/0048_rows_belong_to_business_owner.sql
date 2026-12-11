-- GastroMetrics — lo que escribe el equipo es del dueño del negocio (docs/387).
-- Cada pantalla guardaba owner_id = quien escribe. Si una persona invitada creaba recetas,
-- ventas o pedidos en un negocio ajeno, esas filas quedaban a su nombre:
--   - owner_id apunta a auth.users con «on delete cascade»: si esa persona eliminaba su
--     cuenta, se borraban las recetas y ventas que había cargado en el negocio del dueño;
--   - los respaldos, la papelera de cuenta y «Borrar contenido» del dueño (por owner_id) no
--     las veían;
--   - la política «_owner_all» (auth.uid() = owner_id) le dejaba leer sus propias filas aunque
--     no tuviera «Ver costos» (0044).
-- Ahora un disparador pone siempre owner_id = dueño del negocio en toda fila con business_id,
-- y se corrigen las filas que ya existían. El espacio principal (business_id nulo) no cambia.
--
-- Cómo aplicar: pegar completo en el SQL Editor de Supabase y correr. Re-corrible.

create or replace function public.stamp_business_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  real_owner uuid;
begin
  if new.business_id is not null then
    select owner_id into real_owner from businesses where id = new.business_id;
    if real_owner is not null then
      new.owner_id := real_owner;
    end if;
  end if;
  return new;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'ingredients', 'recipes', 'recipes_trash', 'inventory_items', 'inventory_snapshots', 'menus',
    'purchase_orders', 'invoices', 'sales_imports', 'pos_column_mappings', 'dish_name_mappings', 'pos_data'
  ] loop
    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = t and column_name = 'business_id'
    ) and exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = t and column_name = 'owner_id'
    ) then
      execute format('drop trigger if exists stamp_business_owner on public.%I', t);
      execute format(
        'create trigger stamp_business_owner before insert or update on public.%I
         for each row execute function public.stamp_business_owner()',
        t
      );
      -- Filas que ya estaban a nombre de una persona del equipo.
      execute format(
        'update public.%I x set owner_id = b.owner_id from public.businesses b
         where x.business_id = b.id and x.owner_id is distinct from b.owner_id',
        t
      );
    end if;
  end loop;
end;
$$;
