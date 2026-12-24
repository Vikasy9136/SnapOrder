-- ============================================================================
-- SnapOrder — Store Owner Direct Product Photo Uploads (`product-images/stores/...`)
-- Safe & idempotent: run once in Supabase Dashboard -> SQL Editor.
-- ============================================================================

-- Ensure public bucket `product-images` exists with safe image MIME types & 5MB limit
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-images',
  'product-images',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Public read access for all product photos (`master/...` and `stores/...`)
drop policy if exists "Public read product-images bucket" on storage.objects;
create policy "Public read product-images bucket"
  on storage.objects for select
  using (bucket_id = 'product-images');

-- Allow authenticated store owners (and super admins) to upload into their own folder:
--   product-images/stores/{storeId}/{timestamp}-{slug}.jpg
drop policy if exists "Store owners upload own product-images" on storage.objects;
create policy "Store owners upload own product-images"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = 'stores'
    and exists (
      select 1 from public.shops s
      where s.id::text = (storage.foldername(name))[2]
        and (
          s.owner_id = auth.uid()
          or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
        )
    )
  );

-- Allow store owners to replace/delete their own uploaded product photos
drop policy if exists "Store owners update own product-images" on storage.objects;
create policy "Store owners update own product-images"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = 'stores'
    and exists (
      select 1 from public.shops s
      where s.id::text = (storage.foldername(name))[2]
        and (
          s.owner_id = auth.uid()
          or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
        )
    )
  )
  with check (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = 'stores'
    and exists (
      select 1 from public.shops s
      where s.id::text = (storage.foldername(name))[2]
        and (
          s.owner_id = auth.uid()
          or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
        )
    )
  );

drop policy if exists "Store owners delete own product-images" on storage.objects;
create policy "Store owners delete own product-images"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = 'stores'
    and exists (
      select 1 from public.shops s
      where s.id::text = (storage.foldername(name))[2]
        and (
          s.owner_id = auth.uid()
          or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
        )
    )
  );
