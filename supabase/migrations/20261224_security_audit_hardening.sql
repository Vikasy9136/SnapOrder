-- ============================================================================
-- SnapOrder — Pre-Launch Security Audit Hardening Migration
-- Safe & idempotent: run once in Supabase Dashboard -> SQL Editor.
-- ============================================================================

-- 1. Lock down public.sales_agents (CRITICAL fix)
-- Previously, `anon` had SELECT and the policy included `or is_active = true`,
-- which allowed unauthenticated callers to read agent emails, phones, and
-- password_hash values. Restrict SELECT strictly to Super Admin or the linked
-- authenticated agent row.
revoke select, insert, update, delete on table public.sales_agents from anon;
grant select, insert, update, delete on table public.sales_agents to authenticated;

alter table public.sales_agents enable row level security;

drop policy if exists "Sales agents read own profile" on public.sales_agents;
create policy "Sales agents read own profile"
  on public.sales_agents for select
  to authenticated
  using (
    public.is_super_admin()
    or auth.uid() = auth_user_id
  );

drop policy if exists "Super admin manages sales agents" on public.sales_agents;
create policy "Super admin manages sales agents"
  on public.sales_agents for all
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- 2. Defensively confirm Row Level Security is enabled on all core & add-on tables
do $$
declare
  tbl text;
  tables text[] := array[
    'shops',
    'products',
    'orders',
    'delivery_settings',
    'loyalty_settings',
    'offers',
    'campaigns',
    'subscription_plans',
    'subscription_payments',
    'site_settings',
    'support_tickets',
    'store_email_audit_logs',
    'store_staff',
    'waiter_requests',
    'sales_agents',
    'store_reviews',
    'store_improvement_notices',
    'master_product_images',
    'stock_logs',
    'qr_codes'
  ];
begin
  foreach tbl in array tables loop
    if to_regclass('public.' || tbl) is not null then
      execute format('alter table public.%I enable row level security', tbl);
    end if;
  end loop;
end $$;

-- 3. Post-launch hardening recommendations (intentionally NOT altering active flows):
--    a) Store Staff PINs (`public.store_staff`): currently readable for active staff
--       so the PIN login screen can validate without a server round-trip. Consider
--       moving PIN verification to a SECURITY DEFINER RPC (`verify_staff_pin`) that
--       checks a hashed PIN and revokes `anon` SELECT on `pin_code`.
--    b) Sales Agent Authentication: link each `sales_agents.auth_user_id` to a real
--       Supabase Auth user (with `app_metadata.role = 'reseller'`) so resellers sign
--       in via Supabase Auth instead of matching client-side password hashes.
--    c) Waiter Requests (`public.waiter_requests`): scope UPDATE policy to matching
--       `store_id` owner/admin/authenticated staff once staff sessions use Auth JWTs.
