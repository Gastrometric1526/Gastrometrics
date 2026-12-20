-- Solicitudes de devolución (docs/457): garantía de 14 días sobre el primer pago, renovación
-- accidental (72 horas), cobro duplicado o incorrecto y fallo grave. La persona la pide desde
-- Mi Plan; el dueño la aprueba a mano en /admin → Números → «Reembolsos y cancelaciones»
-- (completa, parcial, crédito o rechazo). Ningún dato de tarjeta: solo referencias de Stripe.
create table if not exists public.refund_requests (
  id uuid primary key default gen_random_uuid(),
  account_id uuid references auth.users (id) on delete set null,
  email text,
  plan_slug text,
  billing_interval text,
  kind text not null check (kind in ('guarantee', 'accidental_renewal', 'duplicate', 'service', 'other')),
  reason text,
  -- El cobro al que se refiere (referencias de Stripe).
  invoice_id text,
  payment_intent_id text,
  amount_cents integer not null default 0,
  currency text not null default 'usd',
  paid_at timestamptz,
  first_payment boolean not null default false,
  -- Lo que dice la política al pedirla (docs/457): el dueño decide igual.
  eligible boolean not null default false,
  refundable_cents integer not null default 0,
  status text not null default 'pending' check (status in ('pending', 'refunded_full', 'refunded_partial', 'credited', 'rejected')),
  refunded_cents integer not null default 0,
  credit_cents integer not null default 0,
  stripe_refund_id text,
  resolved_by text,
  resolved_at timestamptz,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists refund_requests_created_idx on public.refund_requests (created_at desc);
create index if not exists refund_requests_account_idx on public.refund_requests (account_id);

-- Sin políticas: nadie la lee ni la escribe desde el navegador. La escriben
-- /api/billing/refund-request (con la sesión de la persona) y /api/admin/refunds, con la llave de servicio.
alter table public.refund_requests enable row level security;
