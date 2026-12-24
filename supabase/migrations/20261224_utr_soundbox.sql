-- ============================================================================
-- SnapOrder — Mandatory 12-Digit UTR, Duplicate Protection & Soundbox Alerts
-- Safe & idempotent: run once in Supabase Dashboard -> SQL Editor.
-- ============================================================================

-- 1. Add 'paid' status to existing order_payment_status enum (keeps 'verified' for legacy rows)
do $$ begin
  if exists (select 1 from pg_type where typname = 'order_payment_status') then
    alter type public.order_payment_status add value if not exists 'paid';
  end if;
exception when duplicate_object then null; end $$;

-- 2. Add Soundbox preferences to public.shops
alter table public.shops
  add column if not exists soundbox_enabled boolean not null default true,
  add column if not exists soundbox_language text not null default 'en-IN';

do $$ begin
  alter table public.shops
    drop constraint if exists shops_soundbox_language_check;
  alter table public.shops
    add constraint shops_soundbox_language_check
    check (soundbox_language in ('hi-IN', 'en-IN', 'mr-IN', 'gu-IN', 'ta-IN', 'te-IN', 'kn-IN', 'bn-IN'));
exception when undefined_table then null; end $$;

-- 3. Add optional payment rejection note to public.orders
alter table public.orders
  add column if not exists payment_rejection_note text;

-- 4. Clean any malformed whitespace/hyphens in existing utr_number values safely
update public.orders
set utr_number = nullif(regexp_replace(utr_number, '[\s-]+', '', 'g'), '')
where utr_number is not null
  and utr_number ~ '[\s-]';

-- 5. Enforce 12-digit numeric UTR when provided
do $$ begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'orders_utr_number_12_digits_check'
  ) then
    alter table public.orders
      add constraint orders_utr_number_12_digits_check
      check (utr_number is null or utr_number ~ '^[0-9]{12}$') not valid;
  end if;
exception when undefined_table then null; end $$;

-- 6. Block duplicate 12-digit UTRs across different orders
create unique index if not exists idx_orders_unique_utr_number
  on public.orders (utr_number)
  where utr_number is not null;

-- 7. Ensure orders table is included in Supabase Realtime publication
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'orders'
    ) then
      alter publication supabase_realtime add table public.orders;
    end if;
  end if;
exception when others then null; end $$;
