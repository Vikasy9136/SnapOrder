-- Duklo Migration: Delivery GPS Coordinates + Public Order Checkout/Tracking RLS
-- Idempotent and safe to run multiple times in Supabase SQL Editor.

-- 1. Add optional GPS coordinates to public.orders for Google Maps turn-by-turn navigation
alter table public.orders
  add column if not exists delivery_lat double precision,
  add column if not exists delivery_lng double precision;

comment on column public.orders.delivery_lat is 'Optional customer delivery latitude captured during checkout via browser Geolocation API.';
comment on column public.orders.delivery_lng is 'Optional customer delivery longitude captured during checkout via browser Geolocation API.';

-- 2. Ensure public / anonymous customer checkout can INSERT orders and read them back
--    for .insert().select('*'), live tracking, and Supabase Realtime postgres_changes.
grant usage on schema public to anon, authenticated;
grant insert, select on table public.orders to anon, authenticated;

alter table public.orders enable row level security;

drop policy if exists "Customers can place orders" on public.orders;
create policy "Customers can place orders"
  on public.orders
  for insert
  to anon, authenticated
  with check (true);

drop policy if exists "Public can read orders for tracking" on public.orders;
create policy "Public can read orders for tracking"
  on public.orders
  for select
  to anon, authenticated
  using (true);

-- 3. Notify PostgREST to reload schema cache immediately
notify pgrst, 'reload schema';
