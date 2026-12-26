-- ============================================================================
-- Duklo — Update Platform Brand Name Only (Keep Existing Logo Untouched)
-- Safe & idempotent: run once in Supabase Dashboard -> SQL Editor.
-- ============================================================================

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'platform_settings' and column_name = 'brand_name'
  ) then
    alter table public.platform_settings alter column brand_name set default 'Duklo';
    update public.platform_settings
       set brand_name = 'Duklo',
           updated_at = now()
     where id = 1;
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'platform_settings' and column_name = 'app_name'
  ) then
    alter table public.platform_settings alter column app_name set default 'Duklo';
    update public.platform_settings
       set app_name = 'Duklo',
           updated_at = now()
     where id = 1;
  end if;
end;
$$;
