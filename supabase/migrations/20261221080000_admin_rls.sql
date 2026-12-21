-- ============================================================================
-- SnapOrder — Super Admin RLS Policies + Role Check Hardening
-- Safe & idempotent: run once in Supabase SQL Editor.
-- Grants full management ONLY to users with raw_app_meta_data.role = 'admin'.
-- ============================================================================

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

drop policy if exists "Super admins manage all loyalty transactions" on public.loyalty_transactions;
create policy "Super admins manage all loyalty transactions"
  on public.loyalty_transactions for all
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- Promote your Super Admin account after creating it in Authentication -> Users:
-- update auth.users
-- set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role": "admin"}'::jsonb
-- where email = 'vikashometv91@gmail.com';
