-- ============================================================================
-- SnapOrder — Multi-Tenant QR Ordering SaaS & Loyalty Platform
-- Supabase / PostgreSQL Schema (Idempotent & Safe to Re-Run in SQL Editor)
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 0. ENUM TYPES (Safe if already created)
-- ----------------------------------------------------------------------------
do $$ begin
  create type public.business_type as enum ('retail', 'restaurant');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.subscription_plan as enum ('trial', 'monthly', 'yearly');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.shop_status as enum ('active', 'paused');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.dietary_type as enum ('veg', 'non_veg', 'na');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.fulfillment_type as enum ('home_delivery', 'self_pickup', 'dine_in');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_method as enum ('cod', 'upi');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.order_status as enum ('new', 'preparing', 'out_for_delivery', 'delivered', 'cancelled');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.campaign_billing_type as enum ('paid', 'subscription');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.campaign_payment_status as enum ('paid', 'pending', 'included');
exception when duplicate_object then null; end $$;

-- ----------------------------------------------------------------------------
-- 1. SHOPS (Tenants: retail shops & restaurants/cafes)
-- ----------------------------------------------------------------------------
create table if not exists public.shops (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete set null,
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  subdomain_label text generated always as (slug || '.snaporder.app') stored,
  name text not null,
  tagline text not null default '',
  business_type public.business_type not null default 'retail',
  theme_color text not null default '#0B6E4F',
  logo_url text,
  hero_image_url text,
  phone_whatsapp text not null,
  upi_id text not null default '',
  address text not null default '',
  is_open boolean not null default true,
  status public.shop_status not null default 'active',
  plan public.subscription_plan not null default 'trial',
  table_count integer not null default 0 check (table_count >= 0 and table_count <= 200),
  qr_design jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_shops_slug on public.shops (slug);
create index if not exists idx_shops_status on public.shops (status);

-- ----------------------------------------------------------------------------
-- 2. DELIVERY SETTINGS (Per-shop custom delivery rule engine)
-- ----------------------------------------------------------------------------
create table if not exists public.delivery_settings (
  shop_id uuid primary key references public.shops(id) on delete cascade,
  min_order_amount numeric(10, 2) not null default 0 check (min_order_amount >= 0),
  free_delivery_above numeric(10, 2) not null default 500 check (free_delivery_above >= 0),
  delivery_fee_below_threshold numeric(10, 2) not null default 30 check (delivery_fee_below_threshold >= 0),
  home_delivery_enabled boolean not null default true,
  self_pickup_enabled boolean not null default true,
  dine_in_enabled boolean not null default false,
  estimated_time_minutes integer not null default 25 check (estimated_time_minutes > 0),
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 3. LOYALTY SETTINGS (Per-shop reward points configuration)
-- ----------------------------------------------------------------------------
create table if not exists public.loyalty_settings (
  shop_id uuid primary key references public.shops(id) on delete cascade,
  enabled boolean not null default true,
  points_per_100 numeric(10, 2) not null default 5 check (points_per_100 >= 0),
  point_value_inr numeric(10, 2) not null default 1 check (point_value_inr > 0),
  min_points_to_redeem integer not null default 20 check (min_points_to_redeem >= 0),
  max_redeem_percent integer not null default 25 check (max_redeem_percent between 1 and 100),
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 4. PRODUCTS (Retail items or Restaurant menu dishes)
-- ----------------------------------------------------------------------------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  category text not null,
  name text not null,
  description text not null default '',
  price numeric(10, 2) not null check (price >= 0),
  unit text not null default '1 pc',
  image_url text,
  dietary public.dietary_type not null default 'na',
  in_stock boolean not null default true,
  is_bestseller boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_products_shop_category on public.products (shop_id, category);
create index if not exists idx_products_in_stock on public.products (shop_id, in_stock);

-- ----------------------------------------------------------------------------
-- 5. OFFERS (WhatsApp marketing templates & discount codes)
-- ----------------------------------------------------------------------------
create table if not exists public.offers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  template_type text not null check (template_type in ('festival', 'weekend_combo', 'free_delivery', 'new_stock')),
  title text not null,
  discount_percent integer check (discount_percent between 0 and 100),
  promo_code text,
  message_body text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_offers_shop on public.offers (shop_id);

-- ----------------------------------------------------------------------------
-- 6. ORDERS (Customer orders with fulfillment, payment, and loyalty snapshot)
-- ----------------------------------------------------------------------------
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_code text not null unique,
  shop_id uuid not null references public.shops(id) on delete cascade,
  customer_name text not null,
  customer_phone text not null,
  customer_address text not null default '',
  table_number text,
  fulfillment_type public.fulfillment_type not null default 'home_delivery',
  payment_method public.payment_method not null default 'cod',
  status public.order_status not null default 'new',
  items jsonb not null default '[]'::jsonb,
  subtotal numeric(10, 2) not null check (subtotal >= 0),
  delivery_fee numeric(10, 2) not null default 0 check (delivery_fee >= 0),
  loyalty_points_redeemed integer not null default 0 check (loyalty_points_redeemed >= 0),
  loyalty_discount numeric(10, 2) not null default 0 check (loyalty_discount >= 0),
  loyalty_points_earned integer not null default 0 check (loyalty_points_earned >= 0),
  total_amount numeric(10, 2) not null check (total_amount >= 0),
  notes text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_orders_shop_created on public.orders (shop_id, created_at desc);
create index if not exists idx_orders_status on public.orders (shop_id, status);
create index if not exists idx_orders_customer_phone on public.orders (shop_id, customer_phone);

-- ----------------------------------------------------------------------------
-- 7. LOYALTY ACCOUNTS (Customer points ledger per shop & phone number)
-- ----------------------------------------------------------------------------
create table if not exists public.loyalty_accounts (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  customer_phone text not null,
  customer_name text not null default '',
  points_balance integer not null default 0 check (points_balance >= 0),
  lifetime_earned integer not null default 0 check (lifetime_earned >= 0),
  lifetime_redeemed integer not null default 0 check (lifetime_redeemed >= 0),
  updated_at timestamptz not null default now(),
  unique (shop_id, customer_phone)
);

create table if not exists public.loyalty_transactions (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  customer_phone text not null,
  order_id uuid references public.orders(id) on delete set null,
  points_delta integer not null,
  reason text not null,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 8. HOMEPAGE CAMPAIGNS (Admin-managed paid & subscription banner slider)
-- ----------------------------------------------------------------------------
create table if not exists public.campaigns (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  shop_slug text not null,
  shop_name text not null,
  title text not null,
  subtitle text not null default '',
  label text not null default 'Featured',
  cta_text text not null default 'Visit Store',
  accent_color text not null default '#0B6E4F',
  image_url text,
  billing_type public.campaign_billing_type not null default 'paid',
  amount_charged numeric(10, 2) not null default 0 check (amount_charged >= 0),
  payment_status public.campaign_payment_status not null default 'pending',
  duration_days integer not null default 14 check (duration_days > 0),
  start_date date not null default current_date,
  end_date date not null default (current_date + 14),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_campaigns_active_order on public.campaigns (is_active, sort_order, start_date, end_date);

-- ----------------------------------------------------------------------------
-- 9. ROLE GRANTS + ROW LEVEL SECURITY (RLS) — Safe to re-run
-- ----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated;

-- Public storefront read access (still filtered by RLS policies below)
grant select on table
  public.shops,
  public.delivery_settings,
  public.loyalty_settings,
  public.products,
  public.offers,
  public.campaigns
to anon, authenticated;

-- Public checkout can insert orders without login
grant insert on table public.orders to anon, authenticated;

-- Authenticated owners & admins (still strictly enforced by RLS policies below)
grant select, insert, update, delete on table
  public.shops,
  public.delivery_settings,
  public.loyalty_settings,
  public.products,
  public.offers,
  public.orders,
  public.loyalty_accounts,
  public.loyalty_transactions,
  public.campaigns
to authenticated;

alter table public.shops enable row level security;
alter table public.delivery_settings enable row level security;
alter table public.loyalty_settings enable row level security;
alter table public.products enable row level security;
alter table public.offers enable row level security;
alter table public.orders enable row level security;
alter table public.loyalty_accounts enable row level security;
alter table public.loyalty_transactions enable row level security;
alter table public.campaigns enable row level security;

-- Public storefront read policies (customers do not need login)
drop policy if exists "Public can read active shops" on public.shops;
create policy "Public can read active shops"
  on public.shops for select using (status = 'active');

drop policy if exists "Public can read delivery settings" on public.delivery_settings;
create policy "Public can read delivery settings"
  on public.delivery_settings for select using (true);

drop policy if exists "Public can read loyalty settings" on public.loyalty_settings;
create policy "Public can read loyalty settings"
  on public.loyalty_settings for select using (true);

drop policy if exists "Public can read products for active shops" on public.products;
create policy "Public can read products for active shops"
  on public.products for select using (
    exists (select 1 from public.shops s where s.id = shop_id and s.status = 'active')
  );

drop policy if exists "Public can read active offers" on public.offers;
create policy "Public can read active offers"
  on public.offers for select using (is_active = true);

-- Public order creation (no customer login required)
drop policy if exists "Customers can place orders" on public.orders;
create policy "Customers can place orders"
  on public.orders for insert with check (true);

-- Shop owner management policies
drop policy if exists "Owners manage own shop" on public.shops;
create policy "Owners manage own shop"
  on public.shops for all
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

drop policy if exists "Owners manage own delivery settings" on public.delivery_settings;
create policy "Owners manage own delivery settings"
  on public.delivery_settings for all
  using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()));

drop policy if exists "Owners manage own loyalty settings" on public.loyalty_settings;
create policy "Owners manage own loyalty settings"
  on public.loyalty_settings for all
  using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()));

drop policy if exists "Owners manage own products" on public.products;
create policy "Owners manage own products"
  on public.products for all
  using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()));

drop policy if exists "Owners manage own offers" on public.offers;
create policy "Owners manage own offers"
  on public.offers for all
  using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()));

drop policy if exists "Owners manage own orders" on public.orders;
create policy "Owners manage own orders"
  on public.orders for all
  using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()));

drop policy if exists "Owners read own loyalty accounts" on public.loyalty_accounts;
create policy "Owners read own loyalty accounts"
  on public.loyalty_accounts for all
  using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()))
  with check (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()));

drop policy if exists "Public can read active homepage campaigns" on public.campaigns;
create policy "Public can read active homepage campaigns"
  on public.campaigns for select using (
    is_active = true
    and start_date <= current_date
    and end_date >= current_date
  );

-- Super Admin full management policies (strictly verifies server-managed app_metadata.role)
drop policy if exists "Super admins manage all shops" on public.shops;
create policy "Super admins manage all shops"
  on public.shops for all
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists "Super admins manage all delivery settings" on public.delivery_settings;
create policy "Super admins manage all delivery settings"
  on public.delivery_settings for all
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists "Super admins manage all loyalty settings" on public.loyalty_settings;
create policy "Super admins manage all loyalty settings"
  on public.loyalty_settings for all
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists "Super admins manage all products" on public.products;
create policy "Super admins manage all products"
  on public.products for all
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists "Super admins manage all offers" on public.offers;
create policy "Super admins manage all offers"
  on public.offers for all
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists "Super admins manage all orders" on public.orders;
create policy "Super admins manage all orders"
  on public.orders for all
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists "Super admins manage all loyalty accounts" on public.loyalty_accounts;
create policy "Super admins manage all loyalty accounts"
  on public.loyalty_accounts for all
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists "Super admins manage all campaigns" on public.campaigns;
create policy "Super admins manage all campaigns"
  on public.campaigns for all
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists "Owners read own loyalty transactions" on public.loyalty_transactions;
create policy "Owners read own loyalty transactions"
  on public.loyalty_transactions for select
  using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()));

drop policy if exists "Super admins manage all loyalty transactions" on public.loyalty_transactions;
create policy "Super admins manage all loyalty transactions"
  on public.loyalty_transactions for all
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- ----------------------------------------------------------------------------
-- 10. STORAGE BUCKET (Public read media for products, logos & banners)
-- ----------------------------------------------------------------------------
do $$
begin
  insert into storage.buckets (id, name, public)
  values ('snaporder-media', 'snaporder-media', true)
  on conflict (id) do nothing;
exception
  when undefined_table or insufficient_privilege then null;
end $$;

do $$
begin
  drop policy if exists "Public read access for snaporder-media" on storage.objects;
  create policy "Public read access for snaporder-media"
    on storage.objects for select
    using (bucket_id = 'snaporder-media');

  drop policy if exists "Authenticated users upload to snaporder-media" on storage.objects;
  create policy "Authenticated users upload to snaporder-media"
    on storage.objects for insert
    to authenticated
    with check (bucket_id = 'snaporder-media');
exception
  when undefined_table or duplicate_object or insufficient_privilege then null;
end $$;

-- ----------------------------------------------------------------------------
-- 11. REALTIME PUBLICATION (Instant incoming order updates for OwnerDashboard)
-- ----------------------------------------------------------------------------
do $$
begin
  alter publication supabase_realtime add table public.orders;
exception
  when duplicate_object or undefined_object or insufficient_privilege then null;
end $$;
