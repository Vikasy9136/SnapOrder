-- ============================================================================
-- Duklo — Dynamic Store Loyalty Rules, Balance Lookup RPC & Auto-Ledger Trigger
-- Safe & idempotent: run once in Supabase Dashboard -> SQL Editor.
-- ============================================================================

-- 1. Add dynamic store-controlled loyalty thresholds & caps
alter table public.loyalty_settings
  add column if not exists min_order_to_earn numeric(10, 2) not null default 0 check (min_order_to_earn >= 0),
  add column if not exists min_order_to_redeem numeric(10, 2) not null default 0 check (min_order_to_redeem >= 0),
  add column if not exists max_redeem_inr_per_order numeric(10, 2) not null default 0 check (max_redeem_inr_per_order >= 0),
  add column if not exists max_points_per_order integer not null default 0 check (max_points_per_order >= 0);

-- 2. Narrow, privacy-safe customer balance lookup RPC (returns ONLY the caller's phone row for one shop)
create or replace function public.get_customer_loyalty_balance(
  p_shop_id uuid,
  p_phone text
)
returns table (
  shop_id uuid,
  customer_phone text,
  customer_name text,
  points_balance integer,
  lifetime_earned integer,
  lifetime_redeemed integer,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text;
begin
  v_phone := right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10);
  if p_shop_id is null or length(v_phone) < 10 then
    return;
  end if;

  return query
  select
    la.shop_id,
    la.customer_phone,
    la.customer_name,
    la.points_balance,
    la.lifetime_earned,
    la.lifetime_redeemed,
    la.updated_at
  from public.loyalty_accounts la
  where la.shop_id = p_shop_id
    and right(regexp_replace(coalesce(la.customer_phone, ''), '\D', '', 'g'), 10) = v_phone
  order by la.updated_at desc
  limit 1;
end;
$$;

revoke all on function public.get_customer_loyalty_balance(uuid, text) from public;
grant execute on function public.get_customer_loyalty_balance(uuid, text) to anon, authenticated;

-- 3. Automatic, idempotent loyalty ledger sync when orders are created or cancelled
create or replace function public.sync_order_loyalty_accounts()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text;
  v_redeemed integer := greatest(0, coalesce(new.loyalty_points_redeemed, 0));
  v_earned integer := greatest(0, coalesce(new.loyalty_points_earned, 0));
  v_has_earn_tx boolean := false;
  v_has_redeem_tx boolean := false;
  v_has_reversal_tx boolean := false;
begin
  v_phone := right(regexp_replace(coalesce(new.customer_phone, ''), '\D', '', 'g'), 10);
  if new.shop_id is null or length(v_phone) < 10 then
    return new;
  end if;

  -- On INSERT: deduct redeemed points and credit earned points once
  if tg_op = 'INSERT' and new.status <> 'cancelled' then
    if v_redeemed > 0 or v_earned > 0 then
      insert into public.loyalty_accounts (
        shop_id,
        customer_phone,
        customer_name,
        points_balance,
        lifetime_earned,
        lifetime_redeemed,
        updated_at
      )
      values (
        new.shop_id,
        v_phone,
        coalesce(new.customer_name, ''),
        greatest(0, v_earned - v_redeemed),
        v_earned,
        v_redeemed,
        now()
      )
      on conflict (shop_id, customer_phone) do update
        set customer_name = case
              when coalesce(excluded.customer_name, '') <> '' then excluded.customer_name
              else public.loyalty_accounts.customer_name
            end,
            points_balance = greatest(0, public.loyalty_accounts.points_balance - v_redeemed + v_earned),
            lifetime_earned = public.loyalty_accounts.lifetime_earned + v_earned,
            lifetime_redeemed = public.loyalty_accounts.lifetime_redeemed + v_redeemed,
            updated_at = now();

      if v_redeemed > 0 then
        insert into public.loyalty_transactions (shop_id, customer_phone, order_id, points_delta, reason)
        values (new.shop_id, v_phone, new.id, -v_redeemed, 'Redeemed on order ' || coalesce(new.order_code, ''));
      end if;

      if v_earned > 0 then
        insert into public.loyalty_transactions (shop_id, customer_phone, order_id, points_delta, reason)
        values (new.shop_id, v_phone, new.id, v_earned, 'Earned on order ' || coalesce(new.order_code, ''));
      end if;
    end if;
    return new;
  end if;

  -- On UPDATE to cancelled: reverse previous loyalty earn/redeem once
  if tg_op = 'UPDATE' and old.status <> 'cancelled' and new.status = 'cancelled' then
    select exists (
      select 1 from public.loyalty_transactions
      where order_id = new.id and reason like 'Reversal for cancelled order%'
    ) into v_has_reversal_tx;

    if not v_has_reversal_tx then
      select exists (
        select 1 from public.loyalty_transactions
        where order_id = new.id and reason like 'Earned on order%'
      ) into v_has_earn_tx;

      select exists (
        select 1 from public.loyalty_transactions
        where order_id = new.id and reason like 'Redeemed on order%'
      ) into v_has_redeem_tx;

      if v_has_earn_tx or v_has_redeem_tx then
        update public.loyalty_accounts
        set points_balance = greatest(
              0,
              points_balance
              - case when v_has_earn_tx then v_earned else 0 end
              + case when v_has_redeem_tx then v_redeemed else 0 end
            ),
            lifetime_earned = greatest(
              0,
              lifetime_earned - case when v_has_earn_tx then v_earned else 0 end
            ),
            lifetime_redeemed = greatest(
              0,
              lifetime_redeemed - case when v_has_redeem_tx then v_redeemed else 0 end
            ),
            updated_at = now()
        where shop_id = new.shop_id
          and customer_phone = v_phone;

        insert into public.loyalty_transactions (shop_id, customer_phone, order_id, points_delta, reason)
        values (
          new.shop_id,
          v_phone,
          new.id,
          (case when v_has_redeem_tx then v_redeemed else 0 end)
            - (case when v_has_earn_tx then v_earned else 0 end),
          'Reversal for cancelled order ' || coalesce(new.order_code, '')
        );
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_sync_order_loyalty_accounts on public.orders;
create trigger trg_sync_order_loyalty_accounts
  after insert or update of status on public.orders
  for each row execute function public.sync_order_loyalty_accounts();

-- 4. Ensure Realtime publication includes loyalty_settings & loyalty_accounts
do $$
declare
  tbl text;
  rt_tables text[] := array['loyalty_settings', 'loyalty_accounts'];
begin
  foreach tbl in array rt_tables loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    end if;
  end loop;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

notify pgrst, 'reload schema';
