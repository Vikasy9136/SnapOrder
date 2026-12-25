-- ============================================================================
-- SnapOrder — Dynamic Global Brand Settings & Developer Credit (`platform_settings`)
-- Safe & idempotent: run once in Supabase Dashboard -> SQL Editor.
-- ============================================================================

create table if not exists public.platform_settings (
  id integer primary key default 1,
  constraint platform_settings_singleton_id check (id = 1),
  brand_name text not null default 'SnapOrder',
  brand_tagline text not null default 'Smart QR Menu & Local Ordering',
  logo_url text,
  support_email text not null default 'vikashometv91@gmail.com',
  support_phone text,
  support_whatsapp text,
  office_address text,
  website_url text,
  social_links jsonb not null default '{}'::jsonb,
  developer_credit_text text not null default 'Developed by Vikas Yadav',
  developer_credit_url text,
  primary_color text not null default '#FF6B00',
  secondary_color text not null default '#0C831F',
  updated_at timestamptz not null default now()
);

-- Seed the single global row (safe to re-run)
insert into public.platform_settings (id)
values (1)
on conflict (id) do nothing;

-- Public read access for landing page, footers, login screens, receipts & QR sheets
grant select on table public.platform_settings to anon, authenticated;
-- Only authenticated Super Admin can update (enforced by RLS below)
grant insert, update on table public.platform_settings to authenticated;
grant all on table public.platform_settings to service_role;

alter table public.platform_settings enable row level security;

drop policy if exists "Anyone can read platform settings" on public.platform_settings;
create policy "Anyone can read platform settings"
  on public.platform_settings for select
  using (true);

drop policy if exists "Super admin can update platform settings" on public.platform_settings;
create policy "Super admin can update platform settings"
  on public.platform_settings for update
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

drop policy if exists "Super admin can insert platform settings" on public.platform_settings;
create policy "Super admin can insert platform settings"
  on public.platform_settings for insert
  to authenticated
  with check (id = 1 and public.is_super_admin());
