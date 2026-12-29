-- =====================================================================
-- Duklo — Ensure UNIQUE slug on `public.shops` & media storage policies
-- Run once in Supabase SQL Editor. Idempotent and safe to re-run.
-- =====================================================================

-- 1. Guarantee UNIQUE constraint on public.shops(slug) to prevent duplicates
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.shops'::regclass
      and contype = 'u'
      and conkey = array[
        (select attnum from pg_attribute where attrelid = 'public.shops'::regclass and attname = 'slug')
      ]
  ) then
    alter table public.shops
      add constraint unique_shops_slug unique (slug);
  end if;
exception
  when duplicate_table or duplicate_object then
    null;
end $$;

-- 2. Ensure public `snaporder-media` bucket exists (used for store logos & banners)
insert into storage.buckets (id, name, public)
values ('snaporder-media', 'snaporder-media', true)
on conflict (id) do update set public = true;

-- 3. Public read + authenticated upload/update/delete policies for store assets
drop policy if exists "Public read snaporder-media" on storage.objects;
create policy "Public read snaporder-media"
  on storage.objects
  for select
  to public
  using (bucket_id = 'snaporder-media');

drop policy if exists "Authenticated upload snaporder-media" on storage.objects;
create policy "Authenticated upload snaporder-media"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'snaporder-media');

drop policy if exists "Authenticated update snaporder-media" on storage.objects;
create policy "Authenticated update snaporder-media"
  on storage.objects
  for update
  to authenticated
  using (bucket_id = 'snaporder-media')
  with check (bucket_id = 'snaporder-media');

drop policy if exists "Authenticated delete snaporder-media" on storage.objects;
create policy "Authenticated delete snaporder-media"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'snaporder-media');
