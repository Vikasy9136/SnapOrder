-- ============================================================================
-- Duklo — Upgrade 1: Dynamic Referral & Reward System (Stores/Shops/Restaurants)
-- Safe & idempotent: run once in Supabase Dashboard -> SQL Editor.
-- Uses existing public.shops table. Keeps all existing features untouched.
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Add referral columns to public.shops
alter table public.shops
  add column if not exists referral_code text,
  add column if not exists referred_by_store_id uuid references public.shops(id) on delete set null;

create unique index if not exists idx_shops_referral_code_unique
  on public.shops (upper(referral_code))
  where referral_code is not null;

create index if not exists idx_shops_referred_by_store_id
  on public.shops (referred_by_store_id)
  where referred_by_store_id is not null;

-- Helper: generate a unique 6-character uppercase unambiguous referral code (e.g. DK7K9M)
create or replace function public.generate_store_referral_code()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_code text;
  v_bytes bytea;
  v_i integer;
  v_attempts integer := 0;
begin
  loop
    v_attempts := v_attempts + 1;
    -- Bytes 0..5 of a UUIDv4 are purely random and require no external pgcrypto schema lookup
    v_bytes := uuid_send(gen_random_uuid());
    v_code := 'DK';
    for v_i in 0..3 loop
      v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, v_i) % length(v_alphabet)) + 1, 1);
    end loop;

    exit when not exists (
      select 1 from public.shops where upper(referral_code) = upper(v_code)
    );

    if v_attempts > 40 then
      -- expand to 8 chars on extreme collision density
      v_bytes := uuid_send(gen_random_uuid());
      v_code := 'DK';
      for v_i in 0..5 loop
        v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, v_i) % length(v_alphabet)) + 1, 1);
      end loop;
      exit when not exists (
        select 1 from public.shops where upper(referral_code) = upper(v_code)
      );
    end if;
  end loop;
  return v_code;
end;
$$;

-- Trigger: auto-assign unique referral_code on every new shop
create or replace function public.assign_shop_referral_code()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.referral_code is null or trim(new.referral_code) = '' then
    new.referral_code := public.generate_store_referral_code();
  else
    new.referral_code := upper(trim(new.referral_code));
  end if;
  return new;
end;
$$;

drop trigger if exists trg_assign_shop_referral_code on public.shops;
create trigger trg_assign_shop_referral_code
  before insert on public.shops
  for each row execute function public.assign_shop_referral_code();

-- Backfill existing stores that do not have a referral_code yet
do $$
declare
  v_shop record;
begin
  for v_shop in
    select id from public.shops where referral_code is null or trim(referral_code) = ''
  loop
    update public.shops
       set referral_code = public.generate_store_referral_code()
     where id = v_shop.id;
  end loop;
end;
$$;

-- 2. Singleton referral_settings table (controlled by Super Admin)
create table if not exists public.referral_settings (
  id integer primary key default 1,
  constraint referral_settings_singleton_id check (id = 1),
  is_enabled boolean not null default true,
  reward_type text not null default 'both'
    check (reward_type in ('discount', 'cashback', 'both')),
  referrer_reward_amount numeric(10, 2) not null default 100
    check (referrer_reward_amount >= 0),
  referee_reward_amount numeric(10, 2) not null default 50
    check (referee_reward_amount >= 0),
  reward_unit text not null default 'flat'
    check (reward_unit in ('flat', 'percent')),
  min_trigger text not null default 'first_paid_subscription'
    check (min_trigger in ('signup', 'first_paid_subscription')),
  updated_at timestamptz not null default now()
);

insert into public.referral_settings (
  id, is_enabled, reward_type, referrer_reward_amount, referee_reward_amount, reward_unit, min_trigger
)
values (1, true, 'both', 100, 50, 'flat', 'first_paid_subscription')
on conflict (id) do nothing;

-- 3. Referrals tracking table
create table if not exists public.referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_store_id uuid not null references public.shops(id) on delete cascade,
  referee_store_id uuid not null unique references public.shops(id) on delete cascade,
  constraint referrals_no_self_referral check (referrer_store_id <> referee_store_id),
  referral_code_used text not null,
  reward_type text not null default 'discount'
    check (reward_type in ('discount', 'cashback')),
  referrer_reward_amount numeric(10, 2) not null default 0 check (referrer_reward_amount >= 0),
  referee_reward_amount numeric(10, 2) not null default 0 check (referee_reward_amount >= 0),
  status text not null default 'pending'
    check (status in ('pending', 'eligible', 'paid', 'applied_discount', 'rejected')),
  admin_note text,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_referrals_referrer_store on public.referrals (referrer_store_id, created_at desc);
create index if not exists idx_referrals_status on public.referrals (status, created_at desc);

-- 4. Grants & Row Level Security
grant select on table public.referral_settings to anon, authenticated;
grant insert, update, delete on table public.referral_settings to authenticated;
grant all on table public.referral_settings to service_role;

grant select, insert, update, delete on table public.referrals to authenticated;
grant all on table public.referrals to service_role;

alter table public.referral_settings enable row level security;
alter table public.referrals enable row level security;

-- referral_settings policies
drop policy if exists "Public read referral_settings" on public.referral_settings;
create policy "Public read referral_settings"
  on public.referral_settings for select
  to anon, authenticated
  using (true);

drop policy if exists "Super Admin write referral_settings" on public.referral_settings;
create policy "Super Admin write referral_settings"
  on public.referral_settings for all
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- referrals policies: owners read only their own; Super Admin full CRUD
drop policy if exists "Store owners read own referrals" on public.referrals;
create policy "Store owners read own referrals"
  on public.referrals for select
  to authenticated
  using (
    public.is_super_admin()
    or exists (
      select 1 from public.shops s
      where s.owner_id = auth.uid()
        and (s.id = referrals.referrer_store_id or s.id = referrals.referee_store_id)
    )
  );

drop policy if exists "Super Admin insert referrals" on public.referrals;
create policy "Super Admin insert referrals"
  on public.referrals for insert
  to authenticated
  with check (public.is_super_admin());

drop policy if exists "Super Admin update referrals" on public.referrals;
create policy "Super Admin update referrals"
  on public.referrals for update
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

drop policy if exists "Super Admin delete referrals" on public.referrals;
create policy "Super Admin delete referrals"
  on public.referrals for delete
  to authenticated
  using (public.is_super_admin());

-- 5. Safe Public Lookup RPC (no private owner email/phone exposed)
create or replace function public.lookup_referral_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(trim(coalesce(p_code, '')));
  v_settings public.referral_settings%rowtype;
  v_shop record;
begin
  select * into v_settings from public.referral_settings where id = 1;
  if not found then
    return jsonb_build_object('valid', false, 'reason', 'Referral program is not configured yet.');
  end if;

  if not v_settings.is_enabled then
    return jsonb_build_object('valid', false, 'reason', 'Referral program is currently paused.');
  end if;

  if length(v_code) < 4 then
    return jsonb_build_object('valid', false, 'reason', 'Enter a valid referral code.');
  end if;

  select id, name, slug, referral_code
    into v_shop
    from public.shops
   where upper(referral_code) = v_code
     and coalesce(is_banned, false) = false
   limit 1;

  if not found then
    return jsonb_build_object('valid', false, 'reason', 'Referral code not found.');
  end if;

  return jsonb_build_object(
    'valid', true,
    'store_id', v_shop.id,
    'store_name', v_shop.name,
    'slug', v_shop.slug,
    'referral_code', v_shop.referral_code,
    'reward_type', v_settings.reward_type,
    'referrer_reward_amount', v_settings.referrer_reward_amount,
    'referee_reward_amount', v_settings.referee_reward_amount,
    'reward_unit', v_settings.reward_unit,
    'min_trigger', v_settings.min_trigger
  );
end;
$$;

grant execute on function public.lookup_referral_code(text) to anon, authenticated, service_role;

-- 6. Safe RPC to link a referred store on signup (prevents self-referral & duplicates)
create or replace function public.apply_referral_on_signup(
  p_referee_store_id uuid,
  p_referral_code text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(trim(coalesce(p_referral_code, '')));
  v_settings public.referral_settings%rowtype;
  v_referrer public.shops%rowtype;
  v_referee public.shops%rowtype;
  v_existing uuid;
  v_reward_type text;
  v_status text;
  v_inserted public.referrals%rowtype;
begin
  if v_code = '' then
    return jsonb_build_object('ok', false, 'error', 'No referral code provided.');
  end if;

  select * into v_settings from public.referral_settings where id = 1;
  if not found or not v_settings.is_enabled then
    return jsonb_build_object('ok', false, 'error', 'Referral program is currently paused.');
  end if;

  select * into v_referee from public.shops where id = p_referee_store_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'New store record not found.');
  end if;

  if not public.is_super_admin() and v_referee.owner_id is not null and v_referee.owner_id <> auth.uid() then
    return jsonb_build_object('ok', false, 'error', 'Not authorized to apply referral to this store.');
  end if;

  select * into v_referrer
    from public.shops
   where upper(referral_code) = v_code
     and coalesce(is_banned, false) = false
   limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Referral code not found.');
  end if;

  if v_referrer.id = v_referee.id then
    return jsonb_build_object('ok', false, 'error', 'Self-referral is not allowed.');
  end if;

  if v_referrer.owner_id is not null and v_referee.owner_id is not null and v_referrer.owner_id = v_referee.owner_id then
    return jsonb_build_object('ok', false, 'error', 'You cannot refer another store under the same owner account.');
  end if;

  select id into v_existing from public.referrals where referee_store_id = v_referee.id;
  if found then
    return jsonb_build_object('ok', false, 'error', 'This store has already used a referral code.');
  end if;

  v_reward_type := case when v_settings.reward_type = 'cashback' then 'cashback' else 'discount' end;
  v_status := case when v_settings.min_trigger = 'signup' then 'eligible' else 'pending' end;

  update public.shops
     set referred_by_store_id = v_referrer.id,
         updated_at = now()
   where id = v_referee.id;

  insert into public.referrals (
    referrer_store_id,
    referee_store_id,
    referral_code_used,
    reward_type,
    referrer_reward_amount,
    referee_reward_amount,
    status
  )
  values (
    v_referrer.id,
    v_referee.id,
    v_referrer.referral_code,
    v_reward_type,
    v_settings.referrer_reward_amount,
    v_settings.referee_reward_amount,
    v_status
  )
  returning * into v_inserted;

  return jsonb_build_object(
    'ok', true,
    'referral', row_to_json(v_inserted)
  );
end;
$$;

grant execute on function public.apply_referral_on_signup(uuid, text) to authenticated, service_role;

-- 7. Promote pending referral -> eligible when referred store completes its first paid subscription
create or replace function public.mark_referral_eligible_on_paid(p_referee_store_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated public.referrals%rowtype;
  v_is_owner boolean := false;
begin
  select exists (
    select 1 from public.shops s where s.id = p_referee_store_id and s.owner_id = auth.uid()
  ) into v_is_owner;

  if not public.is_super_admin() and coalesce(auth.role(), '') <> 'service_role' and not v_is_owner then
    return jsonb_build_object('ok', false, 'error', 'Forbidden.');
  end if;

  update public.referrals
     set status = 'eligible',
         updated_at = now()
   where referee_store_id = p_referee_store_id
     and status = 'pending'
  returning * into v_updated;

  if not found then
    return jsonb_build_object('ok', true, 'updated', false);
  end if;

  return jsonb_build_object('ok', true, 'updated', true, 'referral', row_to_json(v_updated));
end;
$$;

grant execute on function public.mark_referral_eligible_on_paid(uuid) to authenticated, service_role;
