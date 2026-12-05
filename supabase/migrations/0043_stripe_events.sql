-- docs/377 (punto D de la revisión del backend): cada aviso de Stripe se procesa una sola vez.
-- El webhook anota el id del aviso antes de procesarlo; si Stripe lo entrega dos veces casi a la
-- vez, la llave primaria deja pasar solo uno (y no salen dos correos de «Pago confirmado»).
-- Solo el servidor (service role) la usa: RLS activo y sin políticas = nadie más la lee ni escribe.
-- La tarea diaria borra los de más de 30 días (Stripe reintenta como mucho 3 días).

create table if not exists public.stripe_events (
  id text primary key,
  type text not null,
  received_at timestamptz not null default now()
);

alter table public.stripe_events enable row level security;

create index if not exists stripe_events_received_at_idx on public.stripe_events (received_at);
