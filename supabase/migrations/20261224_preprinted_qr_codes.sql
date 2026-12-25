-- ============================================================================
-- SnapOrder — Role-Based Pre-Printed Unique QR Code System (`public.qr_codes`)
-- Safe & idempotent: run once in Supabase Dashboard -> SQL Editor.
-- Note: SnapOrder stores table is `public.shops`.
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Helper: check whether caller is Super Admin
create or replace function public.is_super_admin()
returns boolean
language sql
stable
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

-- 2. Helper: check whether caller is an active, unbanned Sales Reseller
create or replace function public.is_sales_reseller()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'reseller', false)
    or exists (
      select 1
      from public.sales_agents sa
      where sa.auth_user_id = auth.uid()
        and sa.is_active = true
        and coalesce(sa.is_banned, false) = false
    );
$$;

revoke all on function public.is_sales_reseller() from public;
grant execute on function public.is_sales_reseller() to authenticated, service_role;

-- 3. Main `public.qr_codes` table
create table if not exists public.qr_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  store_id uuid references public.shops(id) on delete set null,
  table_number text,
  batch_name text,
  status text not null default 'unassigned'
    check (status in ('unassigned', 'active', 'blocked')),
  assigned_by uuid references auth.users(id) on delete set null,
  assigned_by_agent_id uuid references public.sales_agents(id) on delete set null,
  assigned_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint qr_codes_code_format_check
    check (code ~ '^[A-Z0-9][A-Z0-9-]{2,31}$')
);

create index if not exists idx_qr_codes_status
  on public.qr_codes (status);

create index if not exists idx_qr_codes_store_id
  on public.qr_codes (store_id)
  where store_id is not null;

create index if not exists idx_qr_codes_batch_name
  on public.qr_codes (batch_name)
  where batch_name is not null;

create index if not exists idx_qr_codes_assigned_by
  on public.qr_codes (assigned_by)
  where assigned_by is not null;

-- Normalize code uppercase + maintain updated_at
create or replace function public.qr_codes_before_write()
returns trigger
language plpgsql
as $$
begin
  new.code := upper(trim(new.code));
  new.table_number := nullif(trim(coalesce(new.table_number, '')), '');
  new.batch_name := nullif(trim(coalesce(new.batch_name, '')), '');
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_qr_codes_before_write on public.qr_codes;
create trigger trg_qr_codes_before_write
  before insert or update on public.qr_codes
  for each row execute function public.qr_codes_before_write();

-- 4. Defense-in-depth trigger: once `active` or `blocked`, ONLY Super Admin may modify
create or replace function public.enforce_qr_code_activation_lock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_is_admin boolean := public.is_super_admin();
  v_is_service boolean := coalesce(auth.role(), '') = 'service_role';
begin
  if not v_is_admin and not v_is_service then
    if old.status = 'active' then
      raise exception 'This QR code is already activated. Only Super Admin can modify it.';
    end if;
    if old.status = 'blocked' then
      raise exception 'This QR code is deactivated or blocked. Only Super Admin can modify it.';
    end if;
    -- Resellers may only transition unassigned -> active with a valid store_id
    if new.status <> 'active' or new.store_id is null then
      raise exception 'Resellers can only activate an unassigned QR code to a store.';
    end if;
    if new.code is distinct from old.code or new.batch_name is distinct from old.batch_name then
      raise exception 'Only Super Admin can change QR code identifier or batch.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_qr_code_activation_lock on public.qr_codes;
create trigger trg_enforce_qr_code_activation_lock
  before update on public.qr_codes
  for each row execute function public.enforce_qr_code_activation_lock();

-- 5. Enable RLS & explicit grants
alter table public.qr_codes enable row level security;

revoke all on table public.qr_codes from anon;
grant select, insert, update, delete on table public.qr_codes to authenticated;
grant all on table public.qr_codes to service_role;

-- Super Admin full override control (generate, view, assign, reassign, unlink, block, delete)
drop policy if exists "Super Admin full control on qr_codes" on public.qr_codes;
create policy "Super Admin full control on qr_codes"
  on public.qr_codes for all
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- Sales Resellers: can read only unassigned QRs or QRs they activated
drop policy if exists "Resellers read unassigned or own qr_codes" on public.qr_codes;
create policy "Resellers read unassigned or own qr_codes"
  on public.qr_codes for select
  to authenticated
  using (
    public.is_sales_reseller()
    and (status = 'unassigned' or assigned_by = auth.uid())
  );

-- Sales Resellers: STRICT one-time activation (unassigned -> active only)
drop policy if exists "Resellers activate unassigned qr_codes once" on public.qr_codes;
create policy "Resellers activate unassigned qr_codes once"
  on public.qr_codes for update
  to authenticated
  using (
    public.is_sales_reseller()
    and status = 'unassigned'
  )
  with check (
    public.is_sales_reseller()
    and status = 'active'
    and store_id is not null
    and assigned_by = auth.uid()
  );

-- 6. Public Smart Redirect Resolver (safe lookup for `/q/:code`, zero table enumeration)
create or replace function public.resolve_qr_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(trim(coalesce(p_code, '')));
  v_qr public.qr_codes%rowtype;
  v_shop record;
begin
  if v_code = '' then
    return jsonb_build_object('found', false, 'status', 'invalid', 'code', '');
  end if;

  select * into v_qr
  from public.qr_codes
  where code = v_code
  limit 1;

  if not found then
    return jsonb_build_object('found', false, 'status', 'invalid', 'code', v_code);
  end if;

  if v_qr.status = 'active' and v_qr.store_id is not null then
    select s.slug, s.name into v_shop
    from public.shops s
    where s.id = v_qr.store_id
    limit 1;

    if not found then
      return jsonb_build_object(
        'found', true,
        'status', 'unassigned',
        'code', v_qr.code
      );
    end if;

    return jsonb_build_object(
      'found', true,
      'status', 'active',
      'code', v_qr.code,
      'storeSlug', v_shop.slug,
      'storeName', v_shop.name,
      'tableNumber', v_qr.table_number
    );
  end if;

  return jsonb_build_object(
    'found', true,
    'status', v_qr.status,
    'code', v_qr.code,
    'tableNumber', v_qr.table_number
  );
end;
$$;

revoke all on function public.resolve_qr_code(text) from public;
grant execute on function public.resolve_qr_code(text) to anon, authenticated, service_role;

-- 7. Atomic One-Time Activation RPC (Reseller or Super Admin)
create or replace function public.activate_preprinted_qr(
  p_code text,
  p_store_id uuid,
  p_table_number text default null,
  p_agent_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(trim(coalesce(p_code, '')));
  v_is_admin boolean := public.is_super_admin();
  v_is_reseller boolean := public.is_sales_reseller();
  v_qr public.qr_codes%rowtype;
  v_store_exists boolean := false;
begin
  if not v_is_admin and not v_is_reseller then
    return jsonb_build_object(
      'ok', false,
      'error', 'Please sign in as a Sales Reseller or Super Admin to activate QR codes.'
    );
  end if;

  if v_code = '' then
    return jsonb_build_object('ok', false, 'error', 'Please enter a valid QR short code.');
  end if;

  select * into v_qr
  from public.qr_codes
  where code = v_code
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'QR code not found. Please check the code.');
  end if;

  if v_qr.status = 'blocked' and not v_is_admin then
    return jsonb_build_object('ok', false, 'error', 'This QR code is deactivated or invalid.');
  end if;

  if v_qr.status = 'active' and not v_is_admin then
    return jsonb_build_object(
      'ok', false,
      'locked', true,
      'error', 'This QR code is already activated. Only Super Admin can modify it.'
    );
  end if;

  select exists(select 1 from public.shops where id = p_store_id) into v_store_exists;
  if not v_store_exists then
    return jsonb_build_object('ok', false, 'error', 'Selected store not found.');
  end if;

  update public.qr_codes
  set store_id = p_store_id,
      table_number = nullif(trim(coalesce(p_table_number, '')), ''),
      status = 'active',
      assigned_by = auth.uid(),
      assigned_by_agent_id = coalesce(p_agent_id, assigned_by_agent_id),
      assigned_at = now(),
      updated_at = now()
  where id = v_qr.id
  returning * into v_qr;

  return jsonb_build_object(
    'ok', true,
    'qr', row_to_json(v_qr)
  );
end;
$$;

revoke all on function public.activate_preprinted_qr(text, uuid, text, uuid) from public, anon;
grant execute on function public.activate_preprinted_qr(text, uuid, text, uuid) to authenticated, service_role;

-- 8. Super Admin Bulk Unique QR Code Generator RPC
create or replace function public.bulk_generate_qr_codes(
  p_prefix text default 'SO',
  p_quantity integer default 10,
  p_batch_name text default null
)
returns setof public.qr_codes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prefix text;
  v_qty integer;
  v_batch text;
  v_start_num integer := 0;
  v_curr integer;
  v_created integer := 0;
  v_code text;
  v_row public.qr_codes%rowtype;
begin
  if not public.is_super_admin() then
    raise exception 'Forbidden: only Super Admin can generate QR batches.';
  end if;

  v_prefix := upper(regexp_replace(trim(coalesce(p_prefix, 'SO')), '[^A-Za-z0-9]', '', 'g'));
  if length(v_prefix) < 2 then
    v_prefix := 'SO';
  end if;
  v_prefix := left(v_prefix, 8);

  v_qty := greatest(1, least(500, coalesce(p_quantity, 10)));
  v_batch := nullif(trim(coalesce(p_batch_name, '')), '');

  -- Find highest numeric suffix for this prefix so codes never collide
  select coalesce(
    max(substring(code from ('^' || v_prefix || '-([0-9]+)$'))::integer),
    0
  )
  into v_start_num
  from public.qr_codes
  where code ~ ('^' || v_prefix || '-[0-9]+$');

  v_curr := v_start_num;
  while v_created < v_qty loop
    v_curr := v_curr + 1;
    v_code := v_prefix || '-' || lpad(v_curr::text, greatest(4, length(v_curr::text)), '0');
    begin
      insert into public.qr_codes (code, batch_name, status)
      values (v_code, v_batch, 'unassigned')
      returning * into v_row;
      v_created := v_created + 1;
      return next v_row;
    exception when unique_violation then
      continue;
    end;
  end loop;
end;
$$;

revoke all on function public.bulk_generate_qr_codes(text, integer, text) from public, anon;
grant execute on function public.bulk_generate_qr_codes(text, integer, text) to authenticated, service_role;
