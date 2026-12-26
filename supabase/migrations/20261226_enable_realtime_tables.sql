-- ============================================================================
-- Duklo — Real-Time Supabase Publication & Replica Identity Setup
-- Safe & idempotent: run once in Supabase Dashboard -> SQL Editor.
-- Enables live postgres_changes broadcasts across orders, shops, qr_codes,
-- referrals, referral_settings, sales_agents, and platform_settings.
-- ============================================================================

do $$
declare
  v_table text;
  v_tables text[] := array[
    'orders',
    'shops',
    'qr_codes',
    'referrals',
    'referral_settings',
    'sales_agents',
    'platform_settings'
  ];
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    raise notice 'Publication supabase_realtime does not exist in this project.';
    return;
  end if;

  foreach v_table in array v_tables loop
    if exists (
      select 1
      from information_schema.tables
      where table_schema = 'public'
        and table_name = v_table
    ) then
      -- Set FULL replica identity so DELETE and filtered UPDATE payloads include all columns
      execute format('alter table public.%I replica identity full', v_table);

      -- Add table to supabase_realtime publication only if not already present
      if not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = v_table
      ) then
        execute format('alter publication supabase_realtime add table public.%I', v_table);
      end if;
    end if;
  end loop;
end;
$$;
