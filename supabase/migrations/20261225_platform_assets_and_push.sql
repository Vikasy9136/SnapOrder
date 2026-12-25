-- ============================================================================
-- SnapOrder — Part A (Platform Assets Storage & Realtime) + Part B (Web Push)
-- Safe & idempotent: run once in Supabase Dashboard -> SQL Editor.
-- ============================================================================

-- 1) Public Storage bucket `platform-assets` for Global Brand Logo uploads
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'platform-assets',
  'platform-assets',
  true,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']
)
on conflict (id) do update
set
  public = true,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];

drop policy if exists "Public can read platform assets" on storage.objects;
create policy "Public can read platform assets"
  on storage.objects for select
  using (bucket_id = 'platform-assets');

drop policy if exists "Super admin can upload platform assets" on storage.objects;
create policy "Super admin can upload platform assets"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'platform-assets' and public.is_super_admin());

drop policy if exists "Super admin can update platform assets" on storage.objects;
create policy "Super admin can update platform assets"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'platform-assets' and public.is_super_admin())
  with check (bucket_id = 'platform-assets' and public.is_super_admin());

drop policy if exists "Super admin can delete platform assets" on storage.objects;
create policy "Super admin can delete platform assets"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'platform-assets' and public.is_super_admin());

-- 2) Enable Supabase Realtime on `public.platform_settings` so brand edits sync live
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'platform_settings'
    ) then
      alter publication supabase_realtime add table public.platform_settings;
    end if;
  end if;
end;
$$;

-- 3) Web Push Subscriptions table (`store_push_subscriptions`)
-- References public.shops(id) (the live store table in SnapOrder).
create table if not exists public.store_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.shops(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);

create index if not exists idx_store_push_subscriptions_store_id
  on public.store_push_subscriptions (store_id);

grant select, insert, update, delete on table public.store_push_subscriptions to authenticated;
grant all on table public.store_push_subscriptions to service_role;

alter table public.store_push_subscriptions enable row level security;

drop policy if exists "Merchants can read own push subscriptions" on public.store_push_subscriptions;
create policy "Merchants can read own push subscriptions"
  on public.store_push_subscriptions for select
  to authenticated
  using (
    public.is_super_admin()
    or exists (
      select 1 from public.shops s
      where s.id = store_push_subscriptions.store_id
        and s.owner_id = auth.uid()
    )
  );

drop policy if exists "Merchants can insert own push subscriptions" on public.store_push_subscriptions;
create policy "Merchants can insert own push subscriptions"
  on public.store_push_subscriptions for insert
  to authenticated
  with check (
    public.is_super_admin()
    or exists (
      select 1 from public.shops s
      where s.id = store_push_subscriptions.store_id
        and s.owner_id = auth.uid()
    )
  );

drop policy if exists "Merchants can update own push subscriptions" on public.store_push_subscriptions;
create policy "Merchants can update own push subscriptions"
  on public.store_push_subscriptions for update
  to authenticated
  using (
    public.is_super_admin()
    or exists (
      select 1 from public.shops s
      where s.id = store_push_subscriptions.store_id
        and s.owner_id = auth.uid()
    )
  )
  with check (
    public.is_super_admin()
    or exists (
      select 1 from public.shops s
      where s.id = store_push_subscriptions.store_id
        and s.owner_id = auth.uid()
    )
  );

drop policy if exists "Merchants can delete own push subscriptions" on public.store_push_subscriptions;
create policy "Merchants can delete own push subscriptions"
  on public.store_push_subscriptions for delete
  to authenticated
  using (
    public.is_super_admin()
    or exists (
      select 1 from public.shops s
      where s.id = store_push_subscriptions.store_id
        and s.owner_id = auth.uid()
    )
  );
