-- Duklo Upgrade: Strict Store Logo/Banner Columns + Restaurant Staff / Waiter Auto-Assignment + Live Table Sessions
-- Run once in Supabase SQL Editor (Project -> SQL Editor -> New Query -> Run).

-- 1. Optional dedicated logo_url & banner_url columns on public.shops (strictly separated)
alter table public.shops
  add column if not exists logo_url text,
  add column if not exists banner_url text;

-- Backfill safely from existing theme_config / hero_image_url without ever swapping logos & banners
update public.shops
set logo_url = coalesce(logo_url, nullif(theme_config->>'logoUrl', ''))
where logo_url is null
  and coalesce(theme_config->>'logoUrl', '') <> ''
  and lower(theme_config->>'logoUrl') not like '%/banners/%'
  and lower(theme_config->>'logoUrl') not like '%/heroes/%';

update public.shops
set banner_url = coalesce(banner_url, nullif(theme_config->>'bannerUrl', ''), nullif(hero_image_url, ''))
where banner_url is null
  and coalesce(nullif(theme_config->>'bannerUrl', ''), nullif(hero_image_url, ''), '') <> ''
  and lower(coalesce(nullif(theme_config->>'bannerUrl', ''), nullif(hero_image_url, ''))) not like '%/logos/%';

-- 2. Restaurant Staff / Waiters Table (exclusively for Restaurant / Cafe / Food Stall stores)
create table if not exists public.restaurant_staff (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.shops(id) on delete cascade,
  auth_user_id uuid references auth.users(id) on delete set null,
  name text not null,
  phone text not null default '',
  email text not null default '',
  role text not null default 'waiter' check (role in ('waiter', 'captain', 'chef', 'cashier', 'manager')),
  pin_code text not null default '',
  is_on_duty boolean not null default true,
  is_active boolean not null default true,
  last_assigned_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_restaurant_staff_store on public.restaurant_staff (store_id, is_active, is_on_duty);
create index if not exists idx_restaurant_staff_auth on public.restaurant_staff (auth_user_id);

-- 3. Live Dine-In Table Session & Waiter Tracking columns on public.table_qr_codes
alter table public.table_qr_codes
  add column if not exists current_status text not null default 'vacant' check (current_status in ('vacant', 'occupied')),
  add column if not exists occupied_since timestamptz,
  add column if not exists assigned_waiter_id uuid references public.restaurant_staff(id) on delete set null,
  add column if not exists active_order_id uuid references public.orders(id) on delete set null;

create index if not exists idx_table_qr_codes_session
  on public.table_qr_codes (store_id, current_status, assigned_waiter_id);

-- Also ensure existing store_staff (if used) has is_on_duty & last_assigned_at for backwards compatibility
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'store_staff'
  ) then
    alter table public.store_staff
      add column if not exists is_on_duty boolean not null default true,
      add column if not exists last_assigned_at timestamptz,
      add column if not exists auth_user_id uuid references auth.users(id) on delete set null;
  end if;
end $$;

-- 4. Enable Row Level Security on restaurant_staff
alter table public.restaurant_staff enable row level security;

drop policy if exists "Owners and admins manage restaurant_staff" on public.restaurant_staff;
create policy "Owners and admins manage restaurant_staff"
  on public.restaurant_staff
  for all
  to authenticated
  using (
    public.is_store_owner(store_id)
    or coalesce(auth.jwt()->'app_metadata'->>'role', '') in ('admin', 'super_admin')
    or auth_user_id = auth.uid()
  )
  with check (
    public.is_store_owner(store_id)
    or coalesce(auth.jwt()->'app_metadata'->>'role', '') in ('admin', 'super_admin')
  );

-- Allow waiters to toggle ONLY their own on-duty state via authenticated session
drop policy if exists "Waiters update own duty status" on public.restaurant_staff;
create policy "Waiters update own duty status"
  on public.restaurant_staff
  for update
  to authenticated
  using (auth_user_id = auth.uid())
  with check (auth_user_id = auth.uid());

-- Allow assigned waiters to read/update their own occupied table sessions
drop policy if exists "Waiters read assigned table_qr_codes" on public.table_qr_codes;
create policy "Waiters read assigned table_qr_codes"
  on public.table_qr_codes
  for select
  to authenticated
  using (
    exists (
      select 1 from public.restaurant_staff rs
      where rs.store_id = table_qr_codes.store_id
        and rs.auth_user_id = auth.uid()
        and rs.is_active = true
    )
  );

-- 5. Enable Supabase Realtime on restaurant_staff, table_qr_codes, and orders
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.restaurant_staff;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.table_qr_codes;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.orders;
    exception when duplicate_object then null;
    end;
  end if;
end $$;
