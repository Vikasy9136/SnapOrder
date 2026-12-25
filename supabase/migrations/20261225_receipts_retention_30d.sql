-- ============================================================================
-- SnapOrder — 30-Day Order Receipt PDF Retention & Daily Auto-Cleanup
-- Safe & idempotent: run once in Supabase Dashboard -> SQL Editor.
-- ============================================================================

-- 1. Add receipt retention columns on public.orders
alter table public.orders
  add column if not exists receipt_url text,
  add column if not exists receipt_expired boolean not null default false;

create index if not exists idx_orders_receipt_retention
  on public.orders (receipt_expired, created_at);

-- 2. Optional Storage bucket for server-stored order receipt PDFs (5 MB PDF limit)
-- SnapOrder also supports zero-storage on-demand client PDFs & SMTP attachments;
-- this bucket ensures cleanup-old-receipts always has a canonical target if used.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'order-receipts',
  'order-receipts',
  false,
  5242880,
  array['application/pdf']
)
on conflict (id) do nothing;

-- ============================================================================
-- 3. Daily Scheduled Cleanup via pg_cron + pg_net (runs every day at 02:30 UTC / 08:00 IST)
-- Before running the block below:
--   a) Deploy Edge Function: supabase functions deploy cleanup-old-receipts --no-verify-jwt
--   b) Set secret:           supabase secrets set CRON_SECRET="replace-with-32-char-random-secret"
--   c) Replace YOUR_PROJECT_REF and YOUR_CRON_SECRET below (or read from vault.decrypted_secrets).
-- ============================================================================

/*
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Remove previous schedule if re-running
select cron.unschedule('snaporder-cleanup-old-receipts')
where exists (
  select 1 from cron.job where jobname = 'snaporder-cleanup-old-receipts'
);

select cron.schedule(
  'snaporder-cleanup-old-receipts',
  '30 2 * * *',
  $$
  select net.http_post(
    url := 'https://pvvylnojlhwokcuvkgeh.supabase.co/functions/v1/bright-function',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', 'YOUR_CRON_SECRET'
    ),
    body := '{"dryRun": false}'::jsonb
  );
  $$
);
*/
