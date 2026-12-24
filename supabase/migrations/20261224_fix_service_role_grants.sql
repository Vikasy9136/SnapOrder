-- ============================================================================
-- SnapOrder — Ensure service_role has explicit privileges for Edge Functions
-- Safe & idempotent: run once in Supabase Dashboard -> SQL Editor.
-- Fixes "Store not found." / 42501 permission denied inside bright-action.
-- ============================================================================

grant usage on schema public to service_role;

grant all privileges on table
  public.shops,
  public.orders
to service_role;

-- Ensure core supporting tables are also accessible to Edge Functions
grant all privileges on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
