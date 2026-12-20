-- 0052 · Seguimiento de cada cuenta en /admin (docs/451): etapa, notas privadas y próximo paso.
-- Solo la lee y la escribe el panel. La cuenta nunca ve estas notas.
create table if not exists public.admin_crm (
  account_id uuid primary key references auth.users (id) on delete cascade,
  stage text not null default 'new' check (stage in ('new', 'to_contact', 'contacted', 'demo_scheduled', 'demo_done', 'trial', 'interested', 'paid', 'not_interested')),
  notes text not null default '' check (char_length(notes) <= 4000),
  next_at date,
  updated_by text,
  updated_at timestamptz not null default now()
);

-- Sin políticas: nadie la lee ni la escribe desde el navegador. Solo las rutas de /admin,
-- con la llave de servicio y después de comprobar la sesión del panel.
alter table public.admin_crm enable row level security;
