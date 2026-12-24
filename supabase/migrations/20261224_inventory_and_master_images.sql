-- ============================================================================
-- SnapOrder — Shared Master Product Images + Real-Time Inventory & Stock Logs
-- Safe & idempotent: run once in Supabase Dashboard -> SQL Editor.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. SHARED MASTER PRODUCT IMAGES TABLE + PUBLIC STORAGE BUCKET
-- ----------------------------------------------------------------------------
create table if not exists public.master_product_images (
  id uuid primary key default gen_random_uuid(),
  normalized_key text not null unique,
  brand text,
  product_name text not null,
  image_url text not null,
  source text not null default 'open_food_facts'
    check (source in ('open_food_facts', 'wikimedia', 'manual_upload', 'admin_verified')),
  is_verified boolean not null default false,
  usage_count integer not null default 1 check (usage_count >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Update existing source check constraint safely if table was already created
do $$ begin
  alter table public.master_product_images
    drop constraint if exists master_product_images_source_check;
  alter table public.master_product_images
    add constraint master_product_images_source_check
    check (source in ('open_food_facts', 'wikimedia', 'manual_upload', 'admin_verified'));
exception when undefined_table then null; end $$;

create unique index if not exists idx_master_product_images_normalized_key
  on public.master_product_images (normalized_key);

create index if not exists idx_master_product_images_brand
  on public.master_product_images (lower(brand))
  where brand is not null;

create index if not exists idx_master_product_images_usage_count
  on public.master_product_images (usage_count desc);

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

alter table public.master_product_images enable row level security;

grant select on public.master_product_images to anon, authenticated;
grant insert on public.master_product_images to authenticated;
grant all on public.master_product_images to service_role;

drop policy if exists "Public can read master product images" on public.master_product_images;
create policy "Public can read master product images"
  on public.master_product_images for select
  using (true);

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

drop policy if exists "Super admins manage master product images" on public.master_product_images;
create policy "Super admins manage master product images"
  on public.master_product_images for all
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- Public Storage bucket `product-images`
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

drop policy if exists "Public read product-images bucket" on storage.objects;
create policy "Public read product-images bucket"
  on storage.objects for select
  using (bucket_id = 'product-images');

drop policy if exists "Authenticated upload product-images master" on storage.objects;
create policy "Authenticated upload product-images master"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = 'master'
  );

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

-- ----------------------------------------------------------------------------
-- 2. PRODUCTS REAL-TIME INVENTORY COLUMNS
-- ----------------------------------------------------------------------------
alter table public.products
  add column if not exists track_stock boolean not null default false,
  add column if not exists stock_qty integer not null default 0 check (stock_qty >= 0),
  add column if not exists low_stock_threshold integer not null default 5 check (low_stock_threshold >= 0),
  add column if not exists is_available boolean not null default true;

-- Sync existing products so live catalogs do not suddenly show Out of Stock
update public.products
set is_available = in_stock
where is_available is distinct from in_stock and track_stock = false;

-- New products created after this migration default to track_stock = true
alter table public.products
  alter column track_stock set default true;

create index if not exists idx_products_shop_stock
  on public.products (shop_id, track_stock, stock_qty);

create index if not exists idx_products_shop_available
  on public.products (shop_id, is_available);

-- Idempotency flags on orders so retries never double-deduct or double-restore stock
alter table public.orders
  add column if not exists stock_deducted boolean not null default false,
  add column if not exists stock_restored boolean not null default false;

-- ----------------------------------------------------------------------------
-- 3. STOCK AUDIT LOGS TABLE (`public.stock_logs`)
-- ----------------------------------------------------------------------------
create table if not exists public.stock_logs (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.shops(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  change_qty integer not null,
  reason text not null
    check (reason in ('online_order', 'order_cancelled_restore', 'offline_sale', 'restock', 'manual_adjustment')),
  note text,
  created_at timestamptz not null default now()
);

create index if not exists idx_stock_logs_store_created
  on public.stock_logs (store_id, created_at desc);

create index if not exists idx_stock_logs_product_created
  on public.stock_logs (product_id, created_at desc);

alter table public.stock_logs enable row level security;

grant select, insert on public.stock_logs to authenticated;
grant all on public.stock_logs to service_role;

drop policy if exists "Owners read own store stock logs" on public.stock_logs;
create policy "Owners read own store stock logs"
  on public.stock_logs for select
  to authenticated
  using (
    exists (
      select 1 from public.shops s
      where s.id = stock_logs.store_id
        and (s.owner_id = auth.uid() or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
    )
  );

drop policy if exists "Owners insert own store stock logs" on public.stock_logs;
create policy "Owners insert own store stock logs"
  on public.stock_logs for insert
  to authenticated
  with check (
    exists (
      select 1 from public.shops s
      where s.id = stock_logs.store_id
        and (s.owner_id = auth.uid() or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
    )
  );

drop policy if exists "Super admins manage all stock logs" on public.stock_logs;
create policy "Super admins manage all stock logs"
  on public.stock_logs for all
  to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- ----------------------------------------------------------------------------
-- 4. ATOMIC RPC: OWNER QUICK STOCK ADJUSTMENT (`-1 Offline`, `- Qty`, `+ Restock`)
-- ----------------------------------------------------------------------------
create or replace function public.adjust_product_stock(
  p_product_id uuid,
  p_change_qty integer,
  p_reason text default 'manual_adjustment',
  p_note text default null
)
returns public.products
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prod public.products%rowtype;
  v_is_allowed boolean := false;
  v_new_qty integer;
  v_new_available boolean;
begin
  if p_reason not in ('online_order', 'order_cancelled_restore', 'offline_sale', 'restock', 'manual_adjustment') then
    raise exception 'Invalid stock log reason: %', p_reason;
  end if;

  select * into v_prod
  from public.products
  where id = p_product_id
  for update;

  if not found then
    raise exception 'Product not found.';
  end if;

  select exists (
    select 1 from public.shops s
    where s.id = v_prod.shop_id
      and (
        s.owner_id = auth.uid()
        or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
      )
  ) into v_is_allowed;

  if not v_is_allowed then
    raise exception 'Forbidden: you do not own this store.';
  end if;

  v_new_qty := greatest(0, coalesce(v_prod.stock_qty, 0) + coalesce(p_change_qty, 0));

  if coalesce(v_prod.track_stock, true) then
    if v_new_qty = 0 then
      v_new_available := false;
    elsif p_change_qty > 0 and v_new_qty > 0 then
      v_new_available := true;
    else
      v_new_available := coalesce(v_prod.is_available, v_prod.in_stock, true);
    end if;
  else
    v_new_available := coalesce(v_prod.is_available, v_prod.in_stock, true);
  end if;

  update public.products
  set stock_qty = v_new_qty,
      is_available = v_new_available,
      in_stock = v_new_available,
      updated_at = now()
  where id = p_product_id
  returning * into v_prod;

  insert into public.stock_logs (store_id, product_id, change_qty, reason, note)
  values (
    v_prod.shop_id,
    v_prod.id,
    p_change_qty,
    p_reason,
    nullif(trim(coalesce(p_note, '')), '')
  );

  return v_prod;
end;
$$;

revoke all on function public.adjust_product_stock(uuid, integer, text, text) from public;
grant execute on function public.adjust_product_stock(uuid, integer, text, text) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. ATOMIC RPC: ONLINE ORDER STOCK DEDUCTION & CANCELLATION RESTORE
--    Uses row-level FOR UPDATE locking + order idempotency flags so concurrent
--    checkouts or double-clicks can never cause negative or double-deducted stock.
-- ----------------------------------------------------------------------------
create or replace function public.deduct_order_stock(
  p_order_id uuid,
  p_restore boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_item jsonb;
  v_product_id uuid;
  v_qty integer;
  v_prod public.products%rowtype;
  v_new_qty integer;
  v_new_available boolean;
  v_updated_count integer := 0;
begin
  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Order not found.');
  end if;

  -- Idempotency guards
  if not p_restore and coalesce(v_order.stock_deducted, false) then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'already_deducted');
  end if;

  if p_restore and (not coalesce(v_order.stock_deducted, false) or coalesce(v_order.stock_restored, false)) then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'nothing_to_restore');
  end if;

  -- Only store owners/admins may restore cancelled order stock
  if p_restore then
    if not exists (
      select 1 from public.shops s
      where s.id = v_order.shop_id
        and (s.owner_id = auth.uid() or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
    ) then
      raise exception 'Forbidden: only the store owner or admin can restore order stock.';
    end if;
  end if;

  for v_item in
    select value from jsonb_array_elements(coalesce(v_order.items, '[]'::jsonb))
  loop
    begin
      v_product_id := (v_item ->> 'productId')::uuid;
    exception when invalid_text_representation then
      continue;
    end;

    v_qty := greatest(0, coalesce((v_item ->> 'quantity')::integer, 0));
    if v_qty = 0 then
      continue;
    end if;

    select * into v_prod
    from public.products
    where id = v_product_id
      and shop_id = v_order.shop_id
    for update;

    if not found or not coalesce(v_prod.track_stock, false) then
      continue;
    end if;

    if p_restore then
      v_new_qty := coalesce(v_prod.stock_qty, 0) + v_qty;
      v_new_available := case when v_new_qty > 0 then true else false end;

      update public.products
      set stock_qty = v_new_qty,
          is_available = v_new_available,
          in_stock = v_new_available,
          updated_at = now()
      where id = v_prod.id;

      insert into public.stock_logs (store_id, product_id, change_qty, reason, note)
      values (
        v_order.shop_id,
        v_prod.id,
        v_qty,
        'order_cancelled_restore',
        'Restored from cancelled order ' || coalesce(v_order.order_code, v_order.id::text)
      );
    else
      v_new_qty := greatest(0, coalesce(v_prod.stock_qty, 0) - v_qty);
      v_new_available := case when v_new_qty = 0 then false else coalesce(v_prod.is_available, v_prod.in_stock, true) end;

      update public.products
      set stock_qty = v_new_qty,
          is_available = v_new_available,
          in_stock = v_new_available,
          updated_at = now()
      where id = v_prod.id;

      insert into public.stock_logs (store_id, product_id, change_qty, reason, note)
      values (
        v_order.shop_id,
        v_prod.id,
        -v_qty,
        'online_order',
        'Online order ' || coalesce(v_order.order_code, v_order.id::text)
      );
    end if;

    v_updated_count := v_updated_count + 1;
  end loop;

  if p_restore then
    update public.orders
    set stock_restored = true,
        updated_at = now()
    where id = v_order.id;
  else
    update public.orders
    set stock_deducted = true,
        updated_at = now()
    where id = v_order.id;
  end if;

  return jsonb_build_object(
    'ok', true,
    'restored', p_restore,
    'updatedProducts', v_updated_count
  );
end;
$$;

revoke all on function public.deduct_order_stock(uuid, boolean) from public;
grant execute on function public.deduct_order_stock(uuid, boolean) to anon, authenticated, service_role;
