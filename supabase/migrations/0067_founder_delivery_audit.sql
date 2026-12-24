-- New reservations only: grandfather existing historical "sent" rows without asserting delivery.
alter table public.engagement_emails_sent add column if not exists delivery_status text;
alter table public.engagement_emails_sent add column if not exists provider_email_id text;
alter table public.engagement_emails_sent add column if not exists delivery_updated_at timestamptz;
alter table public.engagement_emails_sent add column if not exists delivery_error_code text;
create unique index if not exists uq_founder_checkin_audit_account
  on public.engagement_emails_sent(account_id)
  where email_type = 'founder_checkin' and delivery_status is not null;
-- RLS already enabled; no public policy. Only service role/cron receives audit data.
