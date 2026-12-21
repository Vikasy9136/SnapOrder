-- ============================================================================
-- SnapOrder — Dynamic Super Admin User & Role Management RPCs
-- Paste into Supabase Dashboard -> SQL Editor and click Run.
-- Strictly enforces caller app_metadata.role = 'admin' on every function.
-- ============================================================================

-- 1. List real Supabase Auth accounts joined with assigned shops
create or replace function public.admin_list_portal_users()
returns table (
  id uuid,
  email text,
  full_name text,
  role text,
  shop_id uuid,
  shop_slug text,
  shop_name text,
  created_at timestamptz,
  last_sign_in_at timestamptz
)
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'admin' then
    raise exception 'Super Admin access required' using errcode = '42501';
  end if;

  return query
  select
    u.id,
    u.email::text,
    coalesce(
      nullif(trim(u.raw_user_meta_data ->> 'name'), ''),
      nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
      split_part(u.email::text, '@', 1)
    ) as full_name,
    case
      when coalesce(u.raw_app_meta_data ->> 'role', '') = 'admin' then 'admin'
      else 'owner'
    end as role,
    s.id as shop_id,
    s.slug as shop_slug,
    s.name as shop_name,
    u.created_at,
    u.last_sign_in_at
  from auth.users u
  left join lateral (
    select sh.id, sh.slug, sh.name
    from public.shops sh
    where sh.owner_id = u.id
    order by sh.created_at asc
    limit 1
  ) s on true
  order by
    case when coalesce(u.raw_app_meta_data ->> 'role', '') = 'admin' then 0 else 1 end,
    u.created_at asc;
end;
$$;

-- 2. Promote/demote a real Auth user between 'admin' and 'owner', and optionally assign a store
create or replace function public.admin_set_user_role(
  target_user_id uuid,
  new_role text,
  target_shop_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_admin_count integer;
  v_current_role text;
begin
  if coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'admin' then
    raise exception 'Super Admin access required' using errcode = '42501';
  end if;

  if new_role not in ('admin', 'owner') then
    raise exception 'Invalid role. Must be admin or owner.';
  end if;

  select coalesce(raw_app_meta_data ->> 'role', 'owner')
    into v_current_role
  from auth.users
  where id = target_user_id;

  if not found then
    raise exception 'User account not found.';
  end if;

  if v_current_role = 'admin' and new_role <> 'admin' then
    if target_user_id = auth.uid() then
      raise exception 'You cannot remove Super Admin access from your own account.';
    end if;

    select count(*) into v_admin_count
    from auth.users
    where coalesce(raw_app_meta_data ->> 'role', '') = 'admin';

    if v_admin_count <= 1 then
      raise exception 'At least one Super Admin account must remain active.';
    end if;
  end if;

  update auth.users
  set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', new_role)
  where id = target_user_id;

  if new_role = 'admin' then
    -- Clear store ownership link when promoted to global admin (optional, keeps roles unambiguous)
    update public.shops set owner_id = null where owner_id = target_user_id;
  elsif target_shop_id is not null then
    update public.shops set owner_id = null where owner_id = target_user_id and id <> target_shop_id;
    update public.shops set owner_id = target_user_id where id = target_shop_id;
  end if;
end;
$$;

-- 3. Assign or clear a store owner by their real Supabase Auth email
create or replace function public.admin_assign_shop_owner(
  target_shop_id uuid,
  owner_email text
)
returns uuid
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_owner_id uuid;
  v_clean_email text;
begin
  if coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'admin' then
    raise exception 'Super Admin access required' using errcode = '42501';
  end if;

  v_clean_email := lower(trim(coalesce(owner_email, '')));

  if v_clean_email = '' then
    update public.shops set owner_id = null where id = target_shop_id;
    return null;
  end if;

  select id into v_owner_id
  from auth.users
  where lower(email) = v_clean_email
  limit 1;

  if v_owner_id is null then
    raise exception 'No Supabase Auth user found with email "%". Create the user in Authentication -> Users first.', v_clean_email;
  end if;

  update public.shops
  set owner_id = v_owner_id, updated_at = now()
  where id = target_shop_id;

  return v_owner_id;
end;
$$;

-- Restrict execution to authenticated callers only (each RPC further checks app_metadata.role = 'admin')
revoke execute on function public.admin_list_portal_users() from public, anon;
revoke execute on function public.admin_set_user_role(uuid, text, uuid) from public, anon;
revoke execute on function public.admin_assign_shop_owner(uuid, text) from public, anon;

grant execute on function public.admin_list_portal_users() to authenticated;
grant execute on function public.admin_set_user_role(uuid, text, uuid) to authenticated;
grant execute on function public.admin_assign_shop_owner(uuid, text) to authenticated;
