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

do $$ begin
  create type public.order_payment_status as enum ('pending_verification', 'verified', 'cod_pending', 'rejected');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.subscription_payment_status as enum ('paid', 'pending', 'failed', 'simulated');
exception when duplicate_object then null; end $$;

-- ----------------------------------------------------------------------------
-- 0B. HELPER FUNCTION: Super Admin Check (Server-Managed app_metadata.role)
-- ----------------------------------------------------------------------------
create or replace function public.is_super_admin()
returns boolean
language sql
stable
set search_path = public
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

grant execute on function public.is_super_admin() to anon, authenticated;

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
  theme_id text default 'retail-fresh-market',
  theme_config jsonb not null default '{}'::jsonb,
  logo_url text,
  hero_image_url text,
  owner_email text not null default '',
  owner_phone text not null default '',
  phone_whatsapp text not null,
  upi_id text not null default '',
  address text not null default '',
  area text not null default '',
  city text not null default '',
  pincode text not null default '',
  latitude numeric(9, 6),
  longitude numeric(9, 6),
  delivery_radius_km numeric(6, 2) not null default 5 check (delivery_radius_km > 0),
  must_change_password boolean not null default true,
  is_open boolean not null default true,
  status public.shop_status not null default 'active',
  plan public.subscription_plan not null default 'trial',
  plan_id uuid,
  plan_expires_at timestamptz,
  enable_table_ordering boolean not null default false,
  table_count integer not null default 0 check (table_count >= 0 and table_count <= 200),
  table_labels jsonb not null default '[]'::jsonb,
  qr_design jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.shops add column if not exists theme_id text default 'retail-fresh-market';
alter table public.shops add column if not exists theme_config jsonb not null default '{}'::jsonb;
alter table public.shops add column if not exists plan_id uuid;
alter table public.shops add column if not exists plan_expires_at timestamptz;
alter table public.shops add column if not exists owner_email text not null default '';
alter table public.shops add column if not exists owner_phone text not null default '';
alter table public.shops add column if not exists must_change_password boolean not null default false;
alter table public.shops add column if not exists area text not null default '';
alter table public.shops add column if not exists city text not null default '';
alter table public.shops add column if not exists pincode text not null default '';
alter table public.shops add column if not exists latitude numeric(9, 6);
alter table public.shops add column if not exists longitude numeric(9, 6);
alter table public.shops add column if not exists delivery_radius_km numeric(6, 2) not null default 5;
do $$
begin
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'shops'
      and column_name = 'enable_table_ordering'
  ) then
    alter table public.shops add column enable_table_ordering boolean not null default false;
    update public.shops set enable_table_ordering = true where business_type = 'restaurant';
  end if;
end $$;
alter table public.shops add column if not exists table_labels jsonb not null default '[]'::jsonb;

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
  group_order_id text,
  shop_id uuid not null references public.shops(id) on delete cascade,
  customer_name text not null,
  customer_phone text not null,
  customer_address text not null default '',
  table_number text,
  fulfillment_type public.fulfillment_type not null default 'home_delivery',
  payment_method public.payment_method not null default 'cod',
  payment_status public.order_payment_status not null default 'cod_pending',
  utr_number text check (utr_number is null or utr_number ~ '^\d{12}$'),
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

alter table public.orders add column if not exists payment_status public.order_payment_status not null default 'cod_pending';
alter table public.orders add column if not exists utr_number text;
alter table public.orders add column if not exists group_order_id text;

create index if not exists idx_orders_shop_created on public.orders (shop_id, created_at desc);
create index if not exists idx_orders_status on public.orders (shop_id, status);
create index if not exists idx_orders_customer_phone on public.orders (shop_id, customer_phone);
create index if not exists idx_orders_group_order_id on public.orders (group_order_id);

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
-- 8B. DYNAMIC SUBSCRIPTION PLANS & PAYMENTS (Razorpay + Admin Billing)
-- ----------------------------------------------------------------------------
create table if not exists public.subscription_plans (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  price_inr numeric(10, 2) not null default 0 check (price_inr >= 0),
  billing_cycle public.subscription_plan not null default 'monthly',
  duration_days integer not null default 30 check (duration_days > 0),
  max_products integer not null default 100 check (max_products > 0),
  custom_themes_allowed boolean not null default true,
  features jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.subscription_payments (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  shop_name text not null,
  plan_id uuid references public.subscription_plans(id) on delete set null,
  plan_name text not null,
  amount_inr numeric(10, 2) not null default 0 check (amount_inr >= 0),
  status public.subscription_payment_status not null default 'pending',
  provider text not null default 'razorpay' check (provider in ('razorpay', 'razorpay_sandbox', 'manual')),
  razorpay_order_id text,
  razorpay_payment_id text,
  razorpay_signature text,
  period_start timestamptz not null default now(),
  period_end timestamptz not null default (now() + interval '30 days'),
  created_at timestamptz not null default now()
);

create index if not exists idx_sub_plans_active_order on public.subscription_plans (is_active, sort_order);
create index if not exists idx_sub_payments_shop on public.subscription_payments (shop_id, created_at desc);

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
  public.campaigns,
  public.subscription_plans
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
  public.campaigns,
  public.subscription_plans,
  public.subscription_payments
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
alter table public.subscription_plans enable row level security;
alter table public.subscription_payments enable row level security;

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

-- Subscription plans & payments policies
drop policy if exists "Public can read active subscription plans" on public.subscription_plans;
create policy "Public can read active subscription plans"
  on public.subscription_plans for select using (is_active = true);

drop policy if exists "Super admins manage subscription plans" on public.subscription_plans;
create policy "Super admins manage subscription plans"
  on public.subscription_plans for all
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

drop policy if exists "Owners read own subscription payments" on public.subscription_payments;
create policy "Owners read own subscription payments"
  on public.subscription_payments for select
  using (exists (select 1 from public.shops s where s.id = shop_id and s.owner_id = auth.uid()));

drop policy if exists "Super admins manage subscription payments" on public.subscription_payments;
create policy "Super admins manage subscription payments"
  on public.subscription_payments for all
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

-- ----------------------------------------------------------------------------
-- 12. SITE SETTINGS (Dynamic Contact Us, Legal Contact & Landing Demo Video)
-- ----------------------------------------------------------------------------
create table if not exists public.site_settings (
  id text primary key default 'default',
  contact_info jsonb not null default '{}'::jsonb,
  demo_video jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

grant select on table public.site_settings to anon, authenticated;
grant select, insert, update, delete on table public.site_settings to authenticated;

alter table public.site_settings enable row level security;

drop policy if exists "Public can read site settings" on public.site_settings;
create policy "Public can read site settings"
  on public.site_settings for select
  using (true);

drop policy if exists "Super admins manage site settings" on public.site_settings;
create policy "Super admins manage site settings"
  on public.site_settings for all
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- ----------------------------------------------------------------------------
-- 13. COMPLIANCE: EMAIL PREFERENCES & DATA DELETION REQUESTS (DPDP Act)
-- ----------------------------------------------------------------------------
create table if not exists public.email_preferences (
  email text primary key,
  marketing_opt_out boolean not null default false,
  updates_opt_out boolean not null default false,
  all_opt_out boolean not null default false,
  unsubscribe_token text,
  updated_at timestamptz not null default now()
);

grant insert, update on table public.email_preferences to anon, authenticated;
grant select, insert, update, delete on table public.email_preferences to authenticated;

alter table public.email_preferences enable row level security;

drop policy if exists "Public can upsert own email preferences" on public.email_preferences;
create policy "Public can upsert own email preferences"
  on public.email_preferences for insert
  with check (char_length(trim(email)) >= 5 and position('@' in email) > 1);

drop policy if exists "Public can update own email preferences" on public.email_preferences;
create policy "Public can update own email preferences"
  on public.email_preferences for update
  using (true)
  with check (char_length(trim(email)) >= 5 and position('@' in email) > 1);

drop policy if exists "Super admins read email preferences" on public.email_preferences;
create policy "Super admins read email preferences"
  on public.email_preferences for select
  using (public.is_super_admin());

create table if not exists public.data_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  request_code text unique not null,
  full_name text not null,
  contact_identifier text not null,
  account_type text not null check (account_type in ('customer', 'shop_owner')),
  reason text,
  confirmed boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'processing', 'completed')),
  admin_notes text,
  requested_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists idx_deletion_requests_status_requested
  on public.data_deletion_requests (status, requested_at desc);

grant insert on table public.data_deletion_requests to anon, authenticated;
grant select, insert, update, delete on table public.data_deletion_requests to authenticated;

alter table public.data_deletion_requests enable row level security;

drop policy if exists "Public can submit data deletion requests" on public.data_deletion_requests;
create policy "Public can submit data deletion requests"
  on public.data_deletion_requests for insert
  with check (
    confirmed = true
    and char_length(trim(full_name)) >= 2
    and char_length(trim(contact_identifier)) >= 5
    and status = 'pending'
  );

drop policy if exists "Super admins manage data deletion requests" on public.data_deletion_requests;
create policy "Super admins manage data deletion requests"
  on public.data_deletion_requests for all
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- ----------------------------------------------------------------------------
-- 14. SUPPORT DESK TICKETS & STORE EMAIL AUDIT LOGS
-- ----------------------------------------------------------------------------
create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_code text not null unique,
  store_id uuid references public.shops(id) on delete cascade,
  store_name text not null,
  store_slug text not null,
  owner_email text not null default '',
  owner_phone text not null default '',
  type text not null check (
    type in (
      'Email Change Request',
      'Technical Issue / Bug',
      'Payment / UPI Issue',
      'Feature Suggestion',
      'General Feedback',
      'Other'
    )
  ),
  priority text not null default 'Normal' check (priority in ('Low', 'Normal', 'Urgent')),
  subject text not null,
  message text not null,
  requested_new_email text,
  attachment_url text,
  status text not null default 'Open' check (status in ('Open', 'In Progress', 'Resolved')),
  admin_reply text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_support_tickets_store_created
  on public.support_tickets (store_id, created_at desc);
create index if not exists idx_support_tickets_status_created
  on public.support_tickets (status, created_at desc);

grant select, insert, update, delete on table public.support_tickets to authenticated;

alter table public.support_tickets enable row level security;

drop policy if exists "Owners can read own store support tickets" on public.support_tickets;
create policy "Owners can read own store support tickets"
  on public.support_tickets for select
  using (
    public.is_super_admin()
    or exists (
      select 1 from public.shops s
      where s.id = support_tickets.store_id
        and s.owner_id = auth.uid()
    )
  );

drop policy if exists "Owners can submit own store support tickets" on public.support_tickets;
create policy "Owners can submit own store support tickets"
  on public.support_tickets for insert
  with check (
    public.is_super_admin()
    or (
      status = 'Open'
      and admin_reply = ''
      and exists (
        select 1 from public.shops s
        where s.id = support_tickets.store_id
          and s.owner_id = auth.uid()
      )
    )
  );

drop policy if exists "Super admins manage all support tickets" on public.support_tickets;
create policy "Super admins manage all support tickets"
  on public.support_tickets for all
  using (public.is_super_admin())
  with check (public.is_super_admin());

create table if not exists public.store_email_audit_logs (
  id uuid primary key default gen_random_uuid(),
  store_id uuid references public.shops(id) on delete set null,
  old_email text not null,
  new_email text not null,
  reason text not null default '',
  updated_by text not null default 'admin',
  updated_at timestamptz not null default now()
);

create index if not exists idx_store_email_audit_store_updated
  on public.store_email_audit_logs (store_id, updated_at desc);

grant select, insert on table public.store_email_audit_logs to authenticated;

alter table public.store_email_audit_logs enable row level security;

drop policy if exists "Super admins read email audit logs" on public.store_email_audit_logs;
create policy "Super admins read email audit logs"
  on public.store_email_audit_logs for select
  using (public.is_super_admin());

drop policy if exists "Super admins insert email audit logs" on public.store_email_audit_logs;
create policy "Super admins insert email audit logs"
  on public.store_email_audit_logs for insert
  with check (public.is_super_admin());




-- ============================================================================
-- 15. Dynamic Store Timings, Holiday Closures, Order Queue & Scale Indexes
-- ============================================================================

-- Dynamic weekly schedule, temporary pause & holiday closure columns on public.shops
alter table public.shops
  add column if not exists operating_hours jsonb,
  add column if not exists is_temporarily_closed boolean not null default false,
  add column if not exists closure_start_date date,
  add column if not exists closure_end_date date,
  add column if not exists closure_reason text not null default '',
  add column if not exists reopen_time_note text not null default '',
  add column if not exists busy_mode_extra_mins integer not null default 0;

-- Order idempotency & daily sequential queue token columns on public.orders
alter table public.orders
  add column if not exists idempotency_key text,
  add column if not exists queue_position integer,
  add column if not exists estimated_wait_mins integer,
  add column if not exists queue_date date;

-- Duplicate-proof bulk ordering constraint
create unique index if not exists idx_orders_idempotency_key_unique
  on public.orders (idempotency_key)
  where idempotency_key is not null;

-- High-traffic read/write separation indexes for scale
create index if not exists idx_shops_slug
  on public.shops (slug);

create index if not exists idx_shops_status_open
  on public.shops (status, is_open);

create index if not exists idx_orders_shop_created_desc
  on public.orders (shop_id, created_at desc);

create index if not exists idx_orders_status
  on public.orders (status);

create index if not exists idx_orders_group_order_id
  on public.orders (group_order_id)
  where group_order_id is not null;

create index if not exists idx_orders_shop_queue_date
  on public.orders (shop_id, queue_date, queue_position);

create index if not exists idx_products_shop_in_stock
  on public.products (shop_id, in_stock);

-- ============================================================================
-- 16. Multi-Role Staff (Chef KDS + Waiter Panel), KOT & Live Waiter Requests
-- ============================================================================

-- Plan-based staff limit on subscription_plans (Free Trial=1, Growth=5, Pro=20)
alter table public.subscription_plans
  add column if not exists max_staff integer not null default 1;

-- Kitchen prep time & KOT print tracking on public.orders
alter table public.orders
  add column if not exists prep_time_mins integer not null default 15,
  add column if not exists kot_printed boolean not null default false;

-- Store Staff table (Chef, Waiter, Cashier, Manager)
create table if not exists public.store_staff (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.shops(id) on delete cascade,
  name text not null,
  email text not null default '',
  phone text not null default '',
  role text not null check (role in ('chef', 'waiter', 'cashier', 'manager')),
  pin_code text not null check (pin_code ~ '^[0-9]{4,6}$'),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_store_staff_store_active
  on public.store_staff (store_id, is_active);

grant select, insert, update, delete on table public.store_staff to authenticated;
grant select on table public.store_staff to anon;
alter table public.store_staff enable row level security;

drop policy if exists "Owners and admins manage store staff" on public.store_staff;
create policy "Owners and admins manage store staff"
  on public.store_staff for all
  using (
    public.is_super_admin()
    or exists (
      select 1 from public.shops s
      where s.id = store_staff.store_id
        and s.owner_id = auth.uid()
    )
  )
  with check (
    public.is_super_admin()
    or exists (
      select 1 from public.shops s
      where s.id = store_staff.store_id
        and s.owner_id = auth.uid()
    )
  );

drop policy if exists "Staff PIN lookup for active staff" on public.store_staff;
create policy "Staff PIN lookup for active staff"
  on public.store_staff for select
  using (is_active = true);

-- Live Waiter Requests (1-Tap Call Waiter for Dine-In Tables)
create table if not exists public.waiter_requests (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.shops(id) on delete cascade,
  table_number text not null,
  request_items text[] not null default '{}',
  custom_note text not null default '',
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'completed', 'cancelled')),
  queue_position integer not null default 1,
  assigned_staff_id uuid references public.store_staff(id) on delete set null,
  assigned_staff_name text not null default '',
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  completed_at timestamptz
);

create index if not exists idx_waiter_requests_store_status_created
  on public.waiter_requests (store_id, status, created_at);

grant select, insert, update on table public.waiter_requests to anon, authenticated;
grant delete on table public.waiter_requests to authenticated;
alter table public.waiter_requests enable row level security;

drop policy if exists "Public can read waiter requests for store" on public.waiter_requests;
create policy "Public can read waiter requests for store"
  on public.waiter_requests for select
  using (true);

drop policy if exists "Customers can create dine-in waiter requests" on public.waiter_requests;
create policy "Customers can create dine-in waiter requests"
  on public.waiter_requests for insert
  with check (
    status = 'pending'
    and exists (
      select 1 from public.shops s
      where s.id = waiter_requests.store_id
        and s.status = 'active'
    )
  );

drop policy if exists "Staff, owners, and customers can update waiter requests" on public.waiter_requests;
create policy "Staff, owners, and customers can update waiter requests"
  on public.waiter_requests for update
  using (true)
  with check (status in ('pending', 'accepted', 'completed', 'cancelled'));

-- Enable Supabase Realtime for live waiter calls and kitchen sync
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.waiter_requests;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.store_staff;
    exception when duplicate_object then null;
    end;
  end if;
end $$;

-- ============================================================================
-- 17. Sales Agents, Store Approval/Ban Governance, Reviews & Quality Notices
-- ============================================================================

-- 17a. Sales Agents / Resellers table
create table if not exists public.sales_agents (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid references auth.users(id) on delete set null,
  name text not null,
  email text not null,
  phone text not null default '',
  referral_code text not null unique,
  password_hash text not null default '',
  is_active boolean not null default true,
  is_banned boolean not null default false,
  ban_reason text not null default '',
  total_leads integer not null default 0,
  total_approved integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_sales_agents_email_lower
  on public.sales_agents (lower(email));

create index if not exists idx_sales_agents_active
  on public.sales_agents (is_active, is_banned);

grant select, insert, update, delete on table public.sales_agents to authenticated;
revoke all on table public.sales_agents from anon;
alter table public.sales_agents enable row level security;

drop policy if exists "Super admin manages sales agents" on public.sales_agents;
create policy "Super admin manages sales agents"
  on public.sales_agents for all
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

drop policy if exists "Sales agents read own profile" on public.sales_agents;
create policy "Sales agents read own profile"
  on public.sales_agents for select
  to authenticated
  using (
    public.is_super_admin()
    or auth.uid() = auth_user_id
  );

-- 17b. Governance & Rating columns on public.shops
alter table public.shops
  add column if not exists approval_status text not null default 'approved'
    check (approval_status in ('pending_approval', 'approved', 'rejected')),
  add column if not exists onboarded_by_agent_id uuid references public.sales_agents(id) on delete set null,
  add column if not exists is_banned boolean not null default false,
  add column if not exists ban_reason text not null default '',
  add column if not exists rejection_reason text not null default '',
  add column if not exists approved_at timestamptz,
  add column if not exists avg_rating numeric not null default 0,
  add column if not exists review_count integer not null default 0;

create index if not exists idx_shops_approval_status
  on public.shops (approval_status);

create index if not exists idx_shops_onboarded_by_agent
  on public.shops (onboarded_by_agent_id)
  where onboarded_by_agent_id is not null;

create index if not exists idx_shops_avg_rating
  on public.shops (avg_rating asc);

create index if not exists idx_shops_is_banned
  on public.shops (is_banned);

-- 17c. Verified Customer Reviews (one unique review per order)
create table if not exists public.store_reviews (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.shops(id) on delete cascade,
  order_id uuid not null unique references public.orders(id) on delete cascade,
  customer_name text not null default 'Customer',
  customer_phone text not null default '',
  rating integer not null check (rating between 1 and 5),
  comment text not null default '',
  tags text[] not null default '{}',
  created_at timestamptz not null default now()
);

create index if not exists idx_store_reviews_store_created
  on public.store_reviews (store_id, created_at desc);

create index if not exists idx_store_reviews_rating
  on public.store_reviews (store_id, rating);

-- Trigger function to automatically sync shops.avg_rating & shops.review_count
create or replace function public.sync_shop_rating_stats()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target_store_id uuid;
begin
  target_store_id := coalesce(new.store_id, old.store_id);
  update public.shops s
  set
    avg_rating = coalesce(
      (select round(avg(r.rating)::numeric, 2) from public.store_reviews r where r.store_id = target_store_id),
      0
    ),
    review_count = (
      select count(*)::integer from public.store_reviews r where r.store_id = target_store_id
    )
  where s.id = target_store_id;
  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_sync_shop_rating_stats on public.store_reviews;
create trigger trg_sync_shop_rating_stats
  after insert or update or delete on public.store_reviews
  for each row execute function public.sync_shop_rating_stats();

grant select, insert on table public.store_reviews to anon, authenticated;
grant delete on table public.store_reviews to authenticated;
alter table public.store_reviews enable row level security;

drop policy if exists "Public can read store reviews" on public.store_reviews;
create policy "Public can read store reviews"
  on public.store_reviews for select
  using (true);

drop policy if exists "Customers can submit verified review for delivered order" on public.store_reviews;
create policy "Customers can submit verified review for delivered order"
  on public.store_reviews for insert
  with check (
    rating between 1 and 5
    and exists (
      select 1 from public.orders o
      where o.id = store_reviews.order_id
        and o.shop_id = store_reviews.store_id
        and o.status = 'delivered'
    )
  );

drop policy if exists "Super admin can delete spam reviews" on public.store_reviews;
create policy "Super admin can delete spam reviews"
  on public.store_reviews for delete
  using (public.is_super_admin());

-- 17d. Admin Improvement & Upgrade Notices
create table if not exists public.store_improvement_notices (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.shops(id) on delete cascade,
  title text not null,
  message text not null,
  priority text not null default 'warning'
    check (priority in ('info', 'warning', 'critical')),
  status text not null default 'open'
    check (status in ('open', 'acknowledged', 'resolved')),
  created_by text not null default 'SnapOrder Admin',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_store_notices_store_status
  on public.store_improvement_notices (store_id, status, created_at desc);

grant select, insert, update, delete on table public.store_improvement_notices to authenticated;
alter table public.store_improvement_notices enable row level security;

drop policy if exists "Admin manages improvement notices" on public.store_improvement_notices;
create policy "Admin manages improvement notices"
  on public.store_improvement_notices for all
  using (public.is_super_admin())
  with check (public.is_super_admin());

drop policy if exists "Owners read own improvement notices" on public.store_improvement_notices;
create policy "Owners read own improvement notices"
  on public.store_improvement_notices for select
  using (
    public.is_super_admin()
    or exists (
      select 1 from public.shops s
      where s.id = store_improvement_notices.store_id
        and s.owner_id = auth.uid()
    )
  );

drop policy if exists "Owners acknowledge own improvement notices" on public.store_improvement_notices;
create policy "Owners acknowledge own improvement notices"
  on public.store_improvement_notices for update
  using (
    exists (
      select 1 from public.shops s
      where s.id = store_improvement_notices.store_id
        and s.owner_id = auth.uid()
    )
  )
  with check (status in ('acknowledged', 'resolved'));

-- Enable Supabase Realtime for reviews and notices
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.store_reviews;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.store_improvement_notices;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.sales_agents;
    exception when duplicate_object then null;
    end;
  end if;
end $$;

