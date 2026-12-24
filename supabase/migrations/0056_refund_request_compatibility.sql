-- Production had an earlier refund_requests shape (0053's CREATE IF NOT EXISTS
-- did not add fields to an existing table). Add only the current API's missing
-- contract columns; do not rewrite older financial records or infer eligibility
-- / first payment / charge dates from legacy fields. New requests explicitly
-- write their verified values from Stripe. A NULL historical boolean is unknown.
-- Preserve legacy charged_at, eligibility, history, FK and constraints as-is.
alter table public.refund_requests
  add column if not exists email text,
  add column if not exists billing_interval text,
  add column if not exists paid_at timestamptz,
  add column if not exists first_payment boolean,
  add column if not exists eligible boolean,
  add column if not exists note text;

-- Idempotent on a database already created with 0053's complete shape.
alter table public.refund_requests enable row level security;
