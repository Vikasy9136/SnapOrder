-- ============================================================================
-- Duklo — Dynamic Promotions, Banners, Ads, Offers & Order Promo Columns
-- Safe & idempotent: run once in Supabase Dashboard -> SQL Editor.
-- ============================================================================

-- 1. Unified dynamic promotions table (platform + per-store banners, ads, offers, promo codes)
create table if not exists public.promotions (
  id uuid primary key default gen_random_uuid(),
  scope text not null default 'store' check (scope in ('platform', 'store')),
  store_id uuid references public.shops(id) on delete cascade,
  type text not null default 'banner' check (type in ('banner', 'offer', 'ad', 'promo_code')),
  title text not null,
  subtitle text,
  image_url text,
  badge_text text,
  target_type text not null default 'none' check (
    target_type in ('store', 'category', 'product', 'referral', 'custom_url', 'none')
  ),
  target_id text,
  cta_text text not null default '',
  cta_link text not null default '',
  promo_code text,
  discount_type text check (discount_type is null or discount_type in ('flat', 'percent')),
  discount_value numeric(10, 2),
  min_order_amount numeric(10, 2) not null default 0,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  starts_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint promotions_store_scope_check check (
    (scope = 'platform') or (scope = 'store' and store_id is not null)
  )
);

-- Indexes for fast storefront & admin queries
create index if not exists idx_promotions_scope_active_sort
  on public.promotions (scope, is_active, sort_order, created_at desc);

create index if not exists idx_promotions_store_active_sort
  on public.promotions (store_id, is_active, sort_order, created_at desc)
  where store_id is not null;

create index if not exists idx_promotions_promo_code
  on public.promotions (upper(promo_code))
  where promo_code is not null;

-- Keep updated_at current on updates
create or replace function public.set_promotions_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_promotions_updated_at on public.promotions;
create trigger trg_promotions_updated_at
  before update on public.promotions
  for each row execute function public.set_promotions_updated_at();

-- Grants & Row Level Security
grant select on table public.promotions to anon, authenticated;
grant insert, update, delete on table public.promotions to authenticated;

alter table public.promotions enable row level security;

-- Public storefront can read active, currently scheduled promotions (owners & admins can read all their own)
drop policy if exists "Public can read active promotions" on public.promotions;
create policy "Public can read active promotions"
  on public.promotions for select
  to anon, authenticated
  using (
    (
      is_active = true
      and (starts_at is null or starts_at <= now())
      and (expires_at is null or expires_at >= now())
    )
    or public.is_super_admin()
    or (
      store_id is not null
      and exists (
        select 1
        from public.shops s
        where s.id = promotions.store_id
          and s.owner_id = auth.uid()
      )
    )
  );

-- Super Admin has full access to platform & store promotions
drop policy if exists "Super admin manages all promotions" on public.promotions;
create policy "Super admin manages all promotions"
  on public.promotions for all
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- Store owners manage their own store-scoped promotions
drop policy if exists "Store owners manage own promotions" on public.promotions;
create policy "Store owners manage own promotions"
  on public.promotions for all
  to authenticated
  using (
    scope = 'store'
    and store_id is not null
    and exists (
      select 1
      from public.shops s
      where s.id = promotions.store_id
        and s.owner_id = auth.uid()
    )
  )
  with check (
    scope = 'store'
    and store_id is not null
    and exists (
      select 1
      from public.shops s
      where s.id = promotions.store_id
        and s.owner_id = auth.uid()
    )
  );

-- 2. Enable Supabase Realtime postgres_changes on public.promotions
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'promotions'
  ) then
    execute 'alter publication supabase_realtime add table public.promotions';
  end if;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

-- 3. Add promo_code & discount_amount columns to public.orders for checkout attribution
alter table public.orders
  add column if not exists promo_code text,
  add column if not exists discount_amount numeric(10, 2) not null default 0;

-- Refresh PostgREST schema cache
notify pgrst, 'reload schema';
