-- ============================================================================
-- SnapOrder — Admin Manage Store Upgrades (Offers, Banners & Dynamic Themes)
-- Safe & idempotent: run once in Supabase Dashboard -> SQL Editor.
-- ============================================================================

-- 1. Extend public.offers for flat/percent store-specific promo codes pushed by Admin
alter table public.offers
  add column if not exists discount_type text not null default 'percent',
  add column if not exists discount_value numeric not null default 0,
  add column if not exists min_order_amount numeric not null default 0,
  add column if not exists expires_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'offers_discount_type_check'
  ) then
    alter table public.offers
      add constraint offers_discount_type_check
      check (discount_type in ('percent', 'flat'));
  end if;
end $$;

-- 2. Store-specific Promotional Banners & Advertisements
create table if not exists public.store_banners (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.shops(id) on delete cascade,
  headline text not null,
  subtext text not null default '',
  image_url text,
  cta_text text not null default '',
  cta_link text not null default '',
  placement text not null default 'top'
    check (placement in ('top', 'middle')),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_store_banners_store_active
  on public.store_banners (store_id, is_active, sort_order);

grant select on table public.store_banners to anon, authenticated;
grant insert, update, delete on table public.store_banners to authenticated;
alter table public.store_banners enable row level security;

drop policy if exists "Public can read active store banners" on public.store_banners;
create policy "Public can read active store banners"
  on public.store_banners for select
  using (
    is_active = true
    or public.is_super_admin()
    or exists (
      select 1 from public.shops s
      where s.id = store_banners.store_id
        and s.owner_id = auth.uid()
    )
  );

drop policy if exists "Super admin manages store banners" on public.store_banners;
create policy "Super admin manages store banners"
  on public.store_banners for all
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- 3. Dynamic UI Theme & Branding columns on public.shops
alter table public.shops
  add column if not exists store_theme jsonb not null default '{}'::jsonb,
  add column if not exists logo_url text;

-- Allow Super Admins to manage store offers directly from the Admin Manage Store panel
drop policy if exists "Super admin manages all offers" on public.offers;
create policy "Super admin manages all offers"
  on public.offers for all
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());
