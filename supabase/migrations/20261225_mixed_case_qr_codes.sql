-- ============================================================================
-- SnapOrder — Mixed-Case 8-Char Alphanumeric QR Codes (No "SO-" Prefix)
-- Safe & idempotent: run once in Supabase Dashboard -> SQL Editor.
-- Excludes ambiguous characters: 0, O, o, l, 1, I
-- Preserves full compatibility with any existing SO-XXXX codes.
-- ============================================================================

create extension if not exists pgcrypto;

-- 1) Allow mixed-case alphanumeric QR codes (and keep legacy hyphenated SO-XXXX valid)
alter table public.qr_codes
  drop constraint if exists qr_codes_code_format_check;

alter table public.qr_codes
  add constraint qr_codes_code_format_check
  check (code ~ '^[A-Za-z0-9][A-Za-z0-9-]{2,31}$');

-- 2) Preserve mixed-case code on write instead of forcing UPPER()
create or replace function public.qr_codes_before_write()
returns trigger
language plpgsql
as $$
begin
  new.code := trim(new.code);
  new.table_number := nullif(trim(coalesce(new.table_number, '')), '');
  new.batch_name := nullif(trim(coalesce(new.batch_name, '')), '');
  new.updated_at := now();
  return new;
end;
$$;

-- 3) Cryptographically secure 8-char mixed-case alphanumeric code helper
--    Alphabet: 56 unambiguous chars (no 0, O, o, l, 1, I). 224 = 56 * 4 for zero modulo bias.
create or replace function public.generate_random_qr_code(p_length integer default 8)
returns text
language plpgsql
volatile
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  v_len integer := greatest(6, least(16, coalesce(p_length, 8)));
  v_result text := '';
  v_bytes bytea;
  v_byte integer;
begin
  while length(v_result) < v_len loop
    -- Built-in random UUID bytes require no external pgcrypto schema lookup
    v_bytes := uuid_send(gen_random_uuid());
    for i in 0..15 loop
      continue when i = 6 or i = 8; -- skip fixed UUIDv4 version/variant bytes
      v_byte := get_byte(v_bytes, i);
      if v_byte < 224 then
        v_result := v_result || substr(v_alphabet, (v_byte % 56) + 1, 1);
        exit when length(v_result) >= v_len;
      end if;
    end loop;
  end loop;
  return v_result;
end;
$$;

revoke all on function public.generate_random_qr_code(integer) from public, anon, authenticated;
grant execute on function public.generate_random_qr_code(integer) to service_role;

-- 4) Update public resolver: exact match first, case-insensitive fallback, preserves stored case
create or replace function public.resolve_qr_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := trim(coalesce(p_code, ''));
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
    select * into v_qr
    from public.qr_codes
    where lower(code) = lower(v_code)
    limit 1;
  end if;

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

-- 5) Update atomic activation RPC: exact match first, case-insensitive fallback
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
  v_code text := trim(coalesce(p_code, ''));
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
    return jsonb_build_object('ok', false, 'error', 'Please enter a valid QR code.');
  end if;

  select * into v_qr
  from public.qr_codes
  where code = v_code
  for update;

  if not found then
    select * into v_qr
    from public.qr_codes
    where lower(code) = lower(v_code)
    for update;
  end if;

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

-- 6) Super Admin bulk generator: unique random 8-char mixed-case alphanumeric codes (NO "SO-" prefix)
--    Keeps backward-compatible signature (p_prefix ignored).
create or replace function public.bulk_generate_qr_codes(
  p_prefix text default '',
  p_quantity integer default 10,
  p_batch_name text default null
)
returns setof public.qr_codes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_qty integer;
  v_batch text;
  v_created integer := 0;
  v_attempts integer := 0;
  v_max_attempts integer;
  v_code text;
  v_row public.qr_codes%rowtype;
begin
  if not public.is_super_admin() then
    raise exception 'Forbidden: only Super Admin can generate QR batches.';
  end if;

  v_qty := greatest(1, least(500, coalesce(p_quantity, 10)));
  v_max_attempts := v_qty * 20;
  v_batch := nullif(trim(coalesce(p_batch_name, '')), '');

  while v_created < v_qty and v_attempts < v_max_attempts loop
    v_attempts := v_attempts + 1;
    v_code := public.generate_random_qr_code(8);

    if exists (select 1 from public.qr_codes where lower(code) = lower(v_code)) then
      continue;
    end if;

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
