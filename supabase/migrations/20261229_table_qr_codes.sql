-- ============================================================================
-- Duklo — Restaurant-Specific Table QR Code System (`public.table_qr_codes`)
-- Safe & idempotent: run once in Supabase Dashboard -> SQL Editor.
-- Note: Duklo stores table is `public.shops` (restaurant stores have business_type = 'restaurant').
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Helper: check whether caller owns the specified restaurant store
create or replace function public.is_store_owner(p_store_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.shops s
    where s.id = p_store_id
      and s.owner_id = auth.uid()
  );
$$;

revoke all on function public.is_store_owner(uuid) from public;
grant execute on function public.is_store_owner(uuid) to authenticated, service_role;

-- 2. Helper: check whether store is a restaurant/cafe
create or replace function public.is_restaurant_store(p_store_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.shops s
    where s.id = p_store_id
      and lower(coalesce(s.business_type::text, '')) = 'restaurant'
  );
$$;

revoke all on function public.is_restaurant_store(uuid) from public;
grant execute on function public.is_restaurant_store(uuid) to authenticated, service_role;

-- 3. Main `public.table_qr_codes` table
create table if not exists public.table_qr_codes (
  id uuid primary key default gen_random_uuid(),
  qr_code text not null unique,
  store_id uuid references public.shops(id) on delete set null,
  table_number text,
  qr_type text not null default 'pre_printed'
    check (qr_type in ('pre_printed', 'custom')),
  status text not null default 'unassigned'
    check (status in ('unassigned', 'active')),
  assigned_by uuid references auth.users(id) on delete set null,
  assigned_by_role text
    check (assigned_by_role is null or assigned_by_role in ('admin', 'sales_partner', 'owner')),
  activated_at timestamptz,
  created_at timestamptz not null default now(),
  constraint table_qr_codes_code_format_check
    check (qr_code ~ '^[A-Za-z0-9]{8}$')
);

create index if not exists idx_table_qr_codes_store_id
  on public.table_qr_codes (store_id)
  where store_id is not null;

create index if not exists idx_table_qr_codes_type_status
  on public.table_qr_codes (qr_type, status);

create index if not exists idx_table_qr_codes_created_at
  on public.table_qr_codes (created_at desc);

-- Trim table_number cleanly while preserving exact case-sensitive 8-char qr_code
create or replace function public.table_qr_codes_before_write()
returns trigger
language plpgsql
as $$
begin
  new.qr_code := trim(new.qr_code);
  new.table_number := nullif(trim(coalesce(new.table_number, '')), '');
  return new;
end;
$$;

drop trigger if exists trg_table_qr_codes_before_write on public.table_qr_codes;
create trigger trg_table_qr_codes_before_write
  before insert or update on public.table_qr_codes
  for each row execute function public.table_qr_codes_before_write();

-- 4. Defense-in-depth trigger: enforce strict Role-Based Permissions Matrix
create or replace function public.enforce_table_qr_permissions()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_is_admin boolean := public.is_super_admin();
  v_is_service boolean := coalesce(auth.role(), '') = 'service_role';
begin
  if v_is_admin or v_is_service then
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- Only Super Admin can create pre-printed table QRs
    if new.qr_type = 'pre_printed' then
      raise exception 'Only Super Admin can generate pre-printed table QR codes.';
    end if;
    -- Custom table QRs must target a valid restaurant store
    if new.store_id is null or not public.is_restaurant_store(new.store_id) then
      raise exception 'Table QR codes can only be created for Restaurant / Cafe stores.';
    end if;
    -- Sales Partner or Restaurant Owner (own store only) may insert custom QRs
    if public.is_sales_reseller() then
      new.assigned_by_role := 'sales_partner';
    elsif public.is_store_owner(new.store_id) then
      new.assigned_by_role := 'owner';
    else
      raise exception 'Not authorized to create a table QR code for this store.';
    end if;
    new.assigned_by := auth.uid();
    new.status := 'active';
    new.activated_at := coalesce(new.activated_at, now());
    return new;
  end if;

  if tg_op = 'UPDATE' then
    -- Once active (pre_printed or custom), ONLY Super Admin can modify
    if old.status = 'active' then
      raise exception 'Only Super Admin can modify or reassign an active table QR code.';
    end if;
    -- Only Sales Partner can activate unassigned pre-printed table QR codes
    if old.qr_type <> 'pre_printed' or not public.is_sales_reseller() then
      raise exception 'Not authorized to activate this table QR code.';
    end if;
    if new.status <> 'active' or new.store_id is null or new.table_number is null then
      raise exception 'Activating a table QR requires a restaurant store and table number.';
    end if;
    if not public.is_restaurant_store(new.store_id) then
      raise exception 'Pre-printed table QRs can only be linked to Restaurant / Cafe stores.';
    end if;
    if new.qr_code is distinct from old.qr_code or new.qr_type is distinct from old.qr_type then
      raise exception 'Only Super Admin can change QR code identifier or type.';
    end if;
    new.assigned_by := auth.uid();
    new.assigned_by_role := 'sales_partner';
    new.activated_at := now();
    return new;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_table_qr_permissions on public.table_qr_codes;
create trigger trg_enforce_table_qr_permissions
  before insert or update on public.table_qr_codes
  for each row execute function public.enforce_table_qr_permissions();

-- 5. Row Level Security
revoke all on table public.table_qr_codes from anon;
grant select, insert, update, delete on table public.table_qr_codes to authenticated;
alter table public.table_qr_codes enable row level security;

drop policy if exists "Super admin manages all table QRs" on public.table_qr_codes;
create policy "Super admin manages all table QRs"
  on public.table_qr_codes for all
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

drop policy if exists "Sales partners read table QRs" on public.table_qr_codes;
create policy "Sales partners read table QRs"
  on public.table_qr_codes for select
  to authenticated
  using (public.is_sales_reseller());

drop policy if exists "Sales partners activate unassigned pre-printed table QRs" on public.table_qr_codes;
create policy "Sales partners activate unassigned pre-printed table QRs"
  on public.table_qr_codes for update
  to authenticated
  using (public.is_sales_reseller() and qr_type = 'pre_printed' and status = 'unassigned')
  with check (
    public.is_sales_reseller()
    and qr_type = 'pre_printed'
    and status = 'active'
    and store_id is not null
    and table_number is not null
  );

drop policy if exists "Sales partners create custom table QRs" on public.table_qr_codes;
create policy "Sales partners create custom table QRs"
  on public.table_qr_codes for insert
  to authenticated
  with check (
    public.is_sales_reseller()
    and qr_type = 'custom'
    and status = 'active'
    and store_id is not null
    and public.is_restaurant_store(store_id)
  );

drop policy if exists "Restaurant owners read own table QRs" on public.table_qr_codes;
create policy "Restaurant owners read own table QRs"
  on public.table_qr_codes for select
  to authenticated
  using (store_id is not null and public.is_store_owner(store_id));

drop policy if exists "Restaurant owners create own custom table QRs" on public.table_qr_codes;
create policy "Restaurant owners create own custom table QRs"
  on public.table_qr_codes for insert
  to authenticated
  with check (
    qr_type = 'custom'
    and status = 'active'
    and store_id is not null
    and public.is_store_owner(store_id)
    and public.is_restaurant_store(store_id)
  );

-- 6. Safe Public Redirect Resolver for /q/:code (customer dine-in scan)
create or replace function public.resolve_table_qr_redirect(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean text := trim(coalesce(p_code, ''));
  v_row record;
begin
  if v_clean = '' then
    return jsonb_build_object('found', false);
  end if;

  select
    t.qr_code,
    t.qr_type,
    t.status,
    t.store_id,
    t.table_number,
    s.slug as store_slug,
    s.name as store_name
  into v_row
  from public.table_qr_codes t
  left join public.shops s on s.id = t.store_id
  where t.qr_code = v_clean
  limit 1;

  if not found then
    return jsonb_build_object('found', false);
  end if;

  return jsonb_build_object(
    'found', true,
    'qr_code', v_row.qr_code,
    'qr_type', v_row.qr_type,
    'status', v_row.status,
    'store_id', v_row.store_id,
    'store_slug', v_row.store_slug,
    'store_name', v_row.store_name,
    'table_number', v_row.table_number
  );
end;
$$;

revoke all on function public.resolve_table_qr_redirect(text) from public;
grant execute on function public.resolve_table_qr_redirect(text) to anon, authenticated, service_role;

-- 7. Atomic Pre-Printed Table QR Activation RPC (Admin & Sales Partner)
create or replace function public.activate_preprinted_table_qr(
  p_code text,
  p_store_id uuid,
  p_table_number text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean_code text := trim(coalesce(p_code, ''));
  v_clean_table text := nullif(trim(coalesce(p_table_number, '')), '');
  v_is_admin boolean := public.is_super_admin();
  v_is_partner boolean := public.is_sales_reseller();
  v_qr record;
  v_shop record;
  v_updated public.table_qr_codes;
begin
  if not v_is_admin and not v_is_partner then
    return jsonb_build_object('ok', false, 'error', 'Only Super Admin or Sales Partner can activate a pre-printed table QR.');
  end if;

  if v_clean_code = '' then
    return jsonb_build_object('ok', false, 'error', 'Please scan or enter a valid Table QR code.');
  end if;

  if v_clean_table is null then
    return jsonb_build_object('ok', false, 'error', 'Table number is required (e.g., Table 1, T-04, AC-2).');
  end if;

  select id, slug, name, business_type
  into v_shop
  from public.shops
  where id = p_store_id
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Selected restaurant store not found.');
  end if;

  if lower(coalesce(v_shop.business_type::text, '')) <> 'restaurant' then
    return jsonb_build_object('ok', false, 'error', 'Table QR codes are only allowed for Restaurant / Cafe stores.');
  end if;

  select *
  into v_qr
  from public.table_qr_codes
  where qr_code = v_clean_code
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Table QR code not found. Ask Super Admin to generate the Pre-Printed Table QR Kit first.');
  end if;

  if v_qr.qr_type <> 'pre_printed' then
    return jsonb_build_object('ok', false, 'error', 'This code is a custom table QR, not a pre-printed blank standee.');
  end if;

  if v_qr.status = 'active' and not v_is_admin then
    return jsonb_build_object('ok', false, 'locked', true, 'error', 'This Table QR is already activated and locked. Only Super Admin can reassign it.');
  end if;

  update public.table_qr_codes
  set
    store_id = p_store_id,
    table_number = v_clean_table,
    status = 'active',
    assigned_by = auth.uid(),
    assigned_by_role = case when v_is_admin then 'admin' else 'sales_partner' end,
    activated_at = now()
  where id = v_qr.id
  returning * into v_updated;

  return jsonb_build_object(
    'ok', true,
    'record', to_jsonb(v_updated),
    'store_slug', v_shop.slug,
    'store_name', v_shop.name
  );
end;
$$;

revoke all on function public.activate_preprinted_table_qr(text, uuid, text) from public;
grant execute on function public.activate_preprinted_table_qr(text, uuid, text) to authenticated, service_role;

-- 8. Enable Supabase Realtime (`postgres_changes`) on public.table_qr_codes
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'table_qr_codes'
    ) then
      execute 'alter publication supabase_realtime add table public.table_qr_codes';
    end if;
  end if;
end $$;
