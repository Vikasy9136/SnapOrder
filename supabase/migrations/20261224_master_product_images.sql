-- ============================================================================
-- SnapOrder — Shared Master Product Image Library + Storage Bucket
-- Safe & idempotent: run once in Supabase SQL Editor.
-- Caches brand-matched product images permanently in Supabase Storage
-- (`product-images/master/...`) so every store reuses verified images
-- instantaneously with zero repeated external searches.
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Shared Master Product Images table
create table if not exists public.master_product_images (
  id uuid primary key default gen_random_uuid(),
  normalized_key text not null unique,
  brand text,
  product_name text not null,
  image_url text not null,
  source text not null default 'open_food_facts'
    check (source in ('open_food_facts', 'manual_upload', 'admin_verified')),
  is_verified boolean not null default false,
  usage_count integer not null default 1 check (usage_count >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Fast unique lookup index (redundant to UNIQUE constraint, kept explicit for clarity)
create unique index if not exists idx_master_product_images_normalized_key
  on public.master_product_images (normalized_key);

create index if not exists idx_master_product_images_brand
  on public.master_product_images (lower(brand))
  where brand is not null;

create index if not exists idx_master_product_images_usage_count
  on public.master_product_images (usage_count desc);

-- Auto-update `updated_at` timestamp
create or replace function public.set_master_product_images_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_master_product_images_updated_at on public.master_product_images;
create trigger trg_master_product_images_updated_at
  before update on public.master_product_images
  for each row execute function public.set_master_product_images_updated_at();

-- Atomic usage counter helper (used by `find-product-image` Edge Function)
create or replace function public.increment_master_product_image_usage(p_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  update public.master_product_images
  set usage_count = usage_count + 1,
      updated_at = now()
  where id = p_id
  returning usage_count into v_count;
  return v_count;
end;
$$;

revoke all on function public.increment_master_product_image_usage(uuid) from public;
grant execute on function public.increment_master_product_image_usage(uuid) to service_role;

-- 2. Row Level Security (RLS)
alter table public.master_product_images enable row level security;

grant select on public.master_product_images to anon, authenticated;
grant insert on public.master_product_images to authenticated;
grant all on public.master_product_images to service_role;

-- All storefronts & owners can read the shared master catalog
drop policy if exists "Public can read master product images" on public.master_product_images;
create policy "Public can read master product images"
  on public.master_product_images for select
  using (true);

-- Authenticated store owners can contribute unverified manual uploads only
drop policy if exists "Authenticated users can contribute manual master images" on public.master_product_images;
create policy "Authenticated users can contribute manual master images"
  on public.master_product_images for insert
  to authenticated
  with check (
    source = 'manual_upload'
    and is_verified = false
    and usage_count = 1
    and length(trim(normalized_key)) > 0
    and length(trim(product_name)) > 0
    and image_url ~* '^https://'
  );

-- Super Admins can verify, update, or delete any master image entry
drop policy if exists "Super admins manage master product images" on public.master_product_images;
create policy "Super admins manage master product images"
  on public.master_product_images for all
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- 3. Public Supabase Storage bucket `product-images`
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-images',
  'product-images',
  true,
  5242880, -- 5 MB max per image
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Public read access for cached images (`product-images/master/...`)
drop policy if exists "Public read product-images bucket" on storage.objects;
create policy "Public read product-images bucket"
  on storage.objects for select
  using (bucket_id = 'product-images');

-- Authenticated store owners can upload manual product photos into `master/`
drop policy if exists "Authenticated upload product-images master" on storage.objects;
create policy "Authenticated upload product-images master"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = 'master'
  );

-- Super Admins can update/delete cached images if needed
drop policy if exists "Super admins manage product-images bucket" on storage.objects;
create policy "Super admins manage product-images bucket"
  on storage.objects for all
  to authenticated
  using (
    bucket_id = 'product-images'
    and (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  )
  with check (
    bucket_id = 'product-images'
    and (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );
