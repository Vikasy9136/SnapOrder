-- ============================================================================
-- Duklo — Super Admin QR Linking, Unlinking, Reassigning & Explicit RLS Policies
-- Safe & idempotent: run once in Supabase Dashboard -> SQL Editor.
-- Allows BOTH Super Admin (full control) and Sales Resellers (one-time activation)
-- to link pre-printed QR codes to stores seamlessly.
-- ============================================================================

-- 1. Optional metadata column to clearly distinguish Admin vs Reseller assignments
alter table public.qr_codes
  add column if not exists assigned_role text
    check (assigned_role is null or assigned_role in ('admin', 'reseller'));

-- Backfill existing active records cleanly
update public.qr_codes
   set assigned_role = case
     when assigned_by_agent_id is not null then 'reseller'
     when assigned_by is not null then 'admin'
     else null
   end
 where assigned_role is null
   and status = 'active';

-- 2. Re-affirm explicit Super Admin RLS policies (SELECT, INSERT, UPDATE, DELETE)
--    while preserving strict Reseller one-time activation policies.
alter table public.qr_codes enable row level security;

revoke all on table public.qr_codes from anon;
grant select, insert, update, delete on table public.qr_codes to authenticated;
grant all on table public.qr_codes to service_role;

drop policy if exists "Super Admin full control on qr_codes" on public.qr_codes;
drop policy if exists "Super Admin select qr_codes" on public.qr_codes;
drop policy if exists "Super Admin insert qr_codes" on public.qr_codes;
drop policy if exists "Super Admin update qr_codes" on public.qr_codes;
drop policy if exists "Super Admin delete qr_codes" on public.qr_codes;

create policy "Super Admin select qr_codes"
  on public.qr_codes for select
  to authenticated
  using (public.is_super_admin());

create policy "Super Admin insert qr_codes"
  on public.qr_codes for insert
  to authenticated
  with check (public.is_super_admin());

create policy "Super Admin update qr_codes"
  on public.qr_codes for update
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

create policy "Super Admin delete qr_codes"
  on public.qr_codes for delete
  to authenticated
  using (public.is_super_admin());

-- Preserve Reseller SELECT & strict one-time UPDATE (unassigned -> active only)
drop policy if exists "Resellers read unassigned or own qr_codes" on public.qr_codes;
create policy "Resellers read unassigned or own qr_codes"
  on public.qr_codes for select
  to authenticated
  using (
    public.is_sales_reseller()
    and (status = 'unassigned' or assigned_by = auth.uid())
  );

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

-- 3. Update defense-in-depth trigger so Super Admin always bypasses lock,
--    and resellers remain strictly restricted to one-time unassigned -> active.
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
    if new.status <> 'active' or new.store_id is null then
      raise exception 'Resellers can only activate an unassigned QR code to a store.';
    end if;
    if new.code is distinct from old.code or new.batch_name is distinct from old.batch_name then
      raise exception 'Only Super Admin can change QR code identifier or batch.';
    end if;
    new.assigned_role := 'reseller';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_qr_code_activation_lock on public.qr_codes;
create trigger trg_enforce_qr_code_activation_lock
  before update on public.qr_codes
  for each row execute function public.enforce_qr_code_activation_lock();

-- 4. Update atomic activation RPC (both Admin & Reseller) to record assigned_role cleanly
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
      'error', 'Please sign in as a Sales Reseller or Super Admin to link QR codes.'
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
         assigned_role = case when v_is_admin and p_agent_id is null then 'admin' else 'reseller' end,
         assigned_by_agent_id = case when v_is_admin and p_agent_id is null then null else coalesce(p_agent_id, assigned_by_agent_id) end,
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

-- 5. Dedicated Super Admin RPC to Link, Reassign, Unlink, Block, or Restore any QR code
create or replace function public.admin_manage_qr_code(
  p_qr_id uuid,
  p_status text,
  p_store_id uuid default null,
  p_table_number text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_qr public.qr_codes%rowtype;
  v_status text := lower(trim(coalesce(p_status, '')));
  v_store_exists boolean := false;
begin
  if not public.is_super_admin() then
    return jsonb_build_object(
      'ok', false,
      'error', 'Forbidden: only Super Admin can manage QR assignments.'
    );
  end if;

  if v_status not in ('unassigned', 'active', 'blocked') then
    return jsonb_build_object('ok', false, 'error', 'Invalid QR status.');
  end if;

  select * into v_qr
    from public.qr_codes
   where id = p_qr_id
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'QR code not found.');
  end if;

  if v_status = 'active' then
    if p_store_id is null then
      return jsonb_build_object('ok', false, 'error', 'Please select a store to link.');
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
           assigned_role = 'admin',
           assigned_by_agent_id = null,
           assigned_at = now(),
           updated_at = now()
     where id = v_qr.id
    returning * into v_qr;
  elsif v_status = 'unassigned' then
    update public.qr_codes
       set store_id = null,
           table_number = null,
           status = 'unassigned',
           assigned_by = null,
           assigned_role = null,
           assigned_by_agent_id = null,
           assigned_at = null,
           updated_at = now()
     where id = v_qr.id
    returning * into v_qr;
  else
    -- blocked: keep store metadata cleared only if none passed, otherwise preserve for restore
    update public.qr_codes
       set store_id = coalesce(p_store_id, store_id),
           table_number = case
             when p_table_number is not null then nullif(trim(p_table_number), '')
             else table_number
           end,
           status = 'blocked',
           updated_at = now()
     where id = v_qr.id
    returning * into v_qr;
  end if;

  return jsonb_build_object(
    'ok', true,
    'qr', row_to_json(v_qr)
  );
end;
$$;

revoke all on function public.admin_manage_qr_code(uuid, text, uuid, text) from public, anon;
grant execute on function public.admin_manage_qr_code(uuid, text, uuid, text) to authenticated, service_role;
