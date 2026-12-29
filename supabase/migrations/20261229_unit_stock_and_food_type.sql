-- ============================================================================
-- Duklo — Unit-Based Stock Quantities, Decimal Support, Food Type ('egg'),
-- Exact-Stock RPC, Real-Time Checkout Deduction & Realtime Publication
-- Safe & idempotent: run once in Supabase Dashboard -> SQL Editor.
-- ============================================================================

-- 1. Extend public.products with unit-based stock & food_type columns
alter table public.products
  add column if not exists unit_type text not null default 'piece',
  add column if not exists unit_value numeric not null default 1,
  add column if not exists stock_quantity numeric not null default 0,
  add column if not exists is_in_stock boolean not null default true,
  add column if not exists food_type text;

-- Ensure low_stock_threshold supports decimals (e.g. 1.5 kg / 2.5 litre)
do $$ begin
  alter table public.products
    alter column low_stock_threshold type numeric using coalesce(low_stock_threshold, 5)::numeric;
  alter table public.products
    alter column low_stock_threshold set default 5;
exception when undefined_column then
  alter table public.products
    add column low_stock_threshold numeric not null default 5;
end $$;

-- Update constraints safely & idempotently
do $$ begin
  alter table public.products drop constraint if exists products_unit_type_check;
  alter table public.products
    add constraint products_unit_type_check
    check (unit_type in ('kg', 'g', 'litre', 'ml', 'pack', 'piece', 'dozen', 'plate', 'box'));
exception when others then null; end $$;

do $$ begin
  alter table public.products drop constraint if exists products_unit_value_check;
  alter table public.products
    add constraint products_unit_value_check check (unit_value > 0);
exception when others then null; end $$;

do $$ begin
  alter table public.products drop constraint if exists products_stock_quantity_check;
  alter table public.products
    add constraint products_stock_quantity_check check (stock_quantity >= 0);
exception when others then null; end $$;

do $$ begin
  alter table public.products drop constraint if exists products_food_type_check;
  alter table public.products
    add constraint products_food_type_check
    check (food_type is null or food_type in ('veg', 'non_veg', 'egg', 'none'));
exception when others then null; end $$;

-- Safely keep legacy dietary column synced whether it is enum dietary_type or text.
-- NOTE: Using dietary::text in comparisons and checking pg_enum in the trigger avoids
-- PostgreSQL 22P02 ("invalid input value for enum") and 55P04 (unsafe new enum value
-- in same transaction) errors in Supabase SQL Editor.
do $$ begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'products'
      and column_name = 'dietary'
      and data_type = 'text'
  ) then
    alter table public.products drop constraint if exists products_dietary_check;
    alter table public.products
      add constraint products_dietary_check
      check (dietary in ('veg', 'non_veg', 'egg', 'na'));
  end if;
exception when others then null; end $$;

-- Ensure idempotency flags exist on public.orders (safe if already added earlier)
alter table public.orders
  add column if not exists stock_deducted boolean not null default false,
  add column if not exists stock_restored boolean not null default false;

-- 2. Backfill unit_type, unit_value, stock_quantity, is_in_stock, and food_type cleanly
--    For legacy products with unit like '500 ml' or '500 g' and stock_qty = 10 packs,
--    stock_quantity is set to stock_qty * unit_value (5000 ml / 5000 g) so sellable packs stay identical.
update public.products
set
  unit_type = case
    when lower(coalesce(unit, '')) ~ '\mplate\M|\mthali\M|\mbowl\M' then 'plate'
    when lower(coalesce(unit, '')) ~ '\mdozen\M|\mdoz\M' then 'dozen'
    when lower(coalesce(unit, '')) ~ '\mbox\M' then 'box'
    when lower(coalesce(unit, '')) ~ '\mpack\M|\mpkt\M|\mcombo\M' then 'pack'
    when lower(coalesce(unit, '')) ~ '\m(ml|millilitre|milliliter)\M' then 'ml'
    when lower(coalesce(unit, '')) ~ '\m(l|ltr|litre|litres|liter|liters)\M' then 'litre'
    when lower(coalesce(unit, '')) ~ '\m(kg|kgs|kilogram|kilograms)\M' then 'kg'
    when lower(coalesce(unit, '')) ~ '\m(g|gm|gms|gram|grams)\M' then 'g'
    else 'piece'
  end,
  unit_value = coalesce(
    nullif(
      substring(lower(coalesce(unit, '')) from '([0-9]+(?:\.[0-9]+)?)\s*(?:kg|kgs|g|gm|gms|l|ltr|litre|litres|ml|pack|pc|pcs|dozen|doz|plate|box)')::numeric,
      0
    ),
    1
  )
where unit_type = 'piece'
  and unit_value = 1
  and coalesce(unit, '') <> '';

-- Only multiply legacy stock_qty once when stock_quantity is still default 0 and stock_qty > 0
update public.products
set stock_quantity = greatest(0, coalesce(stock_qty, 0)::numeric * greatest(coalesce(unit_value, 1), 1))
where stock_quantity = 0
  and coalesce(stock_qty, 0) > 0;

update public.products
set is_in_stock = coalesce(is_available, in_stock, true)
where is_in_stock is distinct from coalesce(is_available, in_stock, true);

update public.products
set food_type = case
  when dietary::text = 'veg' then 'veg'
  when dietary::text = 'non_veg' then 'non_veg'
  when dietary::text = 'egg' then 'egg'
  else 'none'
end
where food_type is null;

-- 3. Keep legacy columns (stock_qty, in_stock, is_available, dietary) synced with new columns
create or replace function public.sync_product_unit_stock_fields()
returns trigger
language plpgsql
as $$
begin
  -- Sync stock_quantity & legacy stock_qty
  new.stock_quantity := greatest(0, round(coalesce(new.stock_quantity, coalesce(new.stock_qty, 0)::numeric), 3));
  new.stock_qty := greatest(0, floor(new.stock_quantity))::integer;

  -- Sync unit_value
  if new.unit_value is null or new.unit_value <= 0 then
    new.unit_value := 1;
  end if;

  -- Sync unit_type
  if new.unit_type is null or new.unit_type not in ('kg', 'g', 'litre', 'ml', 'pack', 'piece', 'dozen', 'plate', 'box') then
    new.unit_type := 'piece';
  end if;

  -- Sync low_stock_threshold
  new.low_stock_threshold := greatest(0, round(coalesce(new.low_stock_threshold, 5), 3));

  -- Sync availability flags
  if tg_op = 'UPDATE' then
    if new.is_in_stock is distinct from old.is_in_stock then
      new.in_stock := new.is_in_stock;
      new.is_available := new.is_in_stock;
    elsif new.in_stock is distinct from old.in_stock then
      new.is_in_stock := new.in_stock;
      new.is_available := new.in_stock;
    elsif new.is_available is distinct from old.is_available then
      new.is_in_stock := new.is_available;
      new.in_stock := new.is_available;
    end if;
  else
    new.is_in_stock := coalesce(new.is_in_stock, new.is_available, new.in_stock, true);
    new.in_stock := new.is_in_stock;
    new.is_available := new.is_in_stock;
  end if;

  -- Auto out-of-stock when tracking is enabled and stock < 1 selling unit
  if coalesce(new.track_stock, false) and new.stock_quantity <= 0 then
    new.is_in_stock := false;
    new.in_stock := false;
    new.is_available := false;
  end if;

  -- Sync food_type & legacy dietary (safe for both enum dietary_type and text columns)
  declare
    v_old_dietary text := null;
    v_new_dietary text := new.dietary::text;
    v_dietary_is_enum boolean := false;
    v_enum_has_egg boolean := false;
    v_target_dietary text := null;
  begin
    select exists (
      select 1
      from pg_attribute a
      join pg_class c on c.oid = a.attrelid
      join pg_namespace n on n.oid = c.relnamespace
      join pg_type t on t.oid = a.atttypid
      where n.nspname = 'public'
        and c.relname = 'products'
        and a.attname = 'dietary'
        and t.typtype = 'e'
    ) into v_dietary_is_enum;

    if v_dietary_is_enum then
      select exists (
        select 1
        from pg_enum e
        join pg_type t on t.oid = e.enumtypid
        join pg_namespace n on n.oid = t.typnamespace
        where n.nspname = 'public'
          and t.typname = 'dietary_type'
          and e.enumlabel = 'egg'
      ) into v_enum_has_egg;
    end if;

    if tg_op = 'UPDATE' then
      v_old_dietary := old.dietary::text;
      if new.food_type is distinct from old.food_type then
        v_target_dietary := case
          when new.food_type = 'egg' then (case when (not v_dietary_is_enum) or v_enum_has_egg then 'egg' else 'non_veg' end)
          when new.food_type in ('veg', 'non_veg') then new.food_type
          else 'na'
        end;
      elsif v_new_dietary is distinct from v_old_dietary then
        new.food_type := case
          when v_new_dietary in ('veg', 'non_veg', 'egg') then v_new_dietary
          else 'none'
        end;
      end if;
    else
      if new.food_type is null then
        new.food_type := case
          when v_new_dietary in ('veg', 'non_veg', 'egg') then v_new_dietary
          else 'none'
        end;
      else
        v_target_dietary := case
          when new.food_type = 'egg' then (case when (not v_dietary_is_enum) or v_enum_has_egg then 'egg' else 'non_veg' end)
          when new.food_type in ('veg', 'non_veg') then new.food_type
          else 'na'
        end;
      end if;
    end if;

    if v_target_dietary is not null then
      -- jsonb_populate_record converts text -> dietary_type enum (or text) safely at runtime
      new := jsonb_populate_record(new, jsonb_build_object('dietary', v_target_dietary));
    end if;
  end;

  return new;
end;
$$;

drop trigger if exists trg_sync_product_unit_stock on public.products;
create trigger trg_sync_product_unit_stock
  before insert or update on public.products
  for each row execute function public.sync_product_unit_stock_fields();

create index if not exists idx_products_shop_unit_stock
  on public.products (shop_id, unit_type, stock_quantity);

create index if not exists idx_products_shop_food_type
  on public.products (shop_id, food_type);

-- 4. Upgrade stock_logs.change_qty to numeric for decimal kg/litre adjustments
do $$ begin
  alter table public.stock_logs
    alter column change_qty type numeric using change_qty::numeric;
exception when undefined_table then null; end $$;

-- 5. Replace adjust_product_stock with numeric signature (drop legacy integer overload)
drop function if exists public.adjust_product_stock(uuid, integer, text, text);

create or replace function public.adjust_product_stock(
  p_product_id uuid,
  p_change_qty numeric,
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
  v_delta numeric;
  v_new_qty numeric;
  v_new_available boolean;
begin
  if p_reason not in (
    'online_order',
    'online_order_delivered',
    'order_cancelled_restore',
    'order_returned_restore',
    'offline_sale',
    'restock',
    'manual_adjustment'
  ) then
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

  v_delta := round(coalesce(p_change_qty, 0), 3);
  v_new_qty := greatest(0, round(coalesce(v_prod.stock_quantity, coalesce(v_prod.stock_qty, 0)::numeric) + v_delta, 3));

  if coalesce(v_prod.track_stock, true) then
    if v_new_qty <= 0 then
      v_new_available := false;
    elsif v_delta > 0 and v_new_qty > 0 then
      v_new_available := true;
    else
      v_new_available := coalesce(v_prod.is_in_stock, v_prod.is_available, v_prod.in_stock, true);
    end if;
  else
    v_new_available := coalesce(v_prod.is_in_stock, v_prod.is_available, v_prod.in_stock, true);
  end if;

  update public.products
  set stock_quantity = v_new_qty,
      is_in_stock = v_new_available,
      is_available = v_new_available,
      in_stock = v_new_available,
      updated_at = now()
  where id = p_product_id
  returning * into v_prod;

  insert into public.stock_logs (store_id, product_id, change_qty, reason, note)
  values (
    v_prod.shop_id,
    v_prod.id,
    v_delta,
    p_reason,
    nullif(trim(coalesce(p_note, '')), '')
  );

  return v_prod;
end;
$$;

revoke all on function public.adjust_product_stock(uuid, numeric, text, text) from public;
grant execute on function public.adjust_product_stock(uuid, numeric, text, text) to authenticated, service_role;

-- 6. Exact stock setter RPC (for "Set Exact Stock" action on Stock Cards)
create or replace function public.set_product_exact_stock(
  p_product_id uuid,
  p_exact_qty numeric,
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
  v_target numeric;
  v_prev numeric;
  v_new_available boolean;
begin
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

  v_prev := round(coalesce(v_prod.stock_quantity, coalesce(v_prod.stock_qty, 0)::numeric), 3);
  v_target := greatest(0, round(coalesce(p_exact_qty, 0), 3));
  v_new_available := case
    when v_target <= 0 then false
    else true
  end;

  update public.products
  set stock_quantity = v_target,
      is_in_stock = v_new_available,
      is_available = v_new_available,
      in_stock = v_new_available,
      updated_at = now()
  where id = p_product_id
  returning * into v_prod;

  insert into public.stock_logs (store_id, product_id, change_qty, reason, note)
  values (
    v_prod.shop_id,
    v_prod.id,
    round(v_target - v_prev, 3),
    'manual_adjustment',
    coalesce(
      nullif(trim(coalesce(p_note, '')), ''),
      'Set exact stock to ' || v_target || ' ' || coalesce(v_prod.unit_type, '')
    )
  );

  return v_prod;
end;
$$;

revoke all on function public.set_product_exact_stock(uuid, numeric, text) from public;
grant execute on function public.set_product_exact_stock(uuid, numeric, text) to authenticated, service_role;

-- 7. Atomic real-time stock deduction helper used on order placement & cancellation restore
--    Deducts (ordered_qty * unit_value) in the product's matching unit_type.
create or replace function public.deduct_order_stock_internal(
  p_order_id uuid,
  p_restore boolean default false,
  p_reason text default 'online_order'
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
  v_qty numeric;
  v_unit_val numeric;
  v_deduct_amt numeric;
  v_prod public.products%rowtype;
  v_cur numeric;
  v_new_qty numeric;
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

  if not p_restore and coalesce(v_order.stock_deducted, false) then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'already_deducted');
  end if;

  if p_restore and (not coalesce(v_order.stock_deducted, false) or coalesce(v_order.stock_restored, false)) then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'nothing_to_restore');
  end if;

  for v_item in
    select value from jsonb_array_elements(coalesce(v_order.items, '[]'::jsonb))
  loop
    begin
      v_product_id := (v_item ->> 'productId')::uuid;
    exception when invalid_text_representation then
      continue;
    end;

    v_qty := greatest(0, coalesce((v_item ->> 'quantity')::numeric, 0));
    if v_qty <= 0 then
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

    v_unit_val := greatest(coalesce(v_prod.unit_value, 1), 0.001);
    v_deduct_amt := round(v_qty * v_unit_val, 3);
    v_cur := greatest(0, coalesce(v_prod.stock_quantity, coalesce(v_prod.stock_qty, 0)::numeric));

    if p_restore then
      v_new_qty := round(v_cur + v_deduct_amt, 3);
      v_new_available := case when v_new_qty >= v_unit_val or v_new_qty > 0 then true else false end;

      update public.products
      set stock_quantity = v_new_qty,
          is_in_stock = v_new_available,
          is_available = v_new_available,
          in_stock = v_new_available,
          updated_at = now()
      where id = v_prod.id;

      insert into public.stock_logs (store_id, product_id, change_qty, reason, note)
      values (
        v_order.shop_id,
        v_prod.id,
        v_deduct_amt,
        case when p_reason in ('order_cancelled_restore', 'order_returned_restore') then p_reason else 'order_cancelled_restore' end,
        'Restored ' || v_deduct_amt || ' ' || coalesce(v_prod.unit_type, '') || ' from Order #' || coalesce(v_order.order_code, v_order.id::text)
      );
    else
      v_new_qty := greatest(0, round(v_cur - v_deduct_amt, 3));
      v_new_available := case
        when v_new_qty <= 0 then false
        when v_new_qty < v_unit_val then false
        else coalesce(v_prod.is_in_stock, v_prod.is_available, v_prod.in_stock, true)
      end;

      update public.products
      set stock_quantity = v_new_qty,
          is_in_stock = v_new_available,
          is_available = v_new_available,
          in_stock = v_new_available,
          updated_at = now()
      where id = v_prod.id;

      insert into public.stock_logs (store_id, product_id, change_qty, reason, note)
      values (
        v_order.shop_id,
        v_prod.id,
        -v_deduct_amt,
        'online_order',
        'Order #' || coalesce(v_order.order_code, v_order.id::text) || ' (-' || v_deduct_amt || ' ' || coalesce(v_prod.unit_type, '') || ')'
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

revoke all on function public.deduct_order_stock_internal(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.deduct_order_stock_internal(uuid, boolean, text) to service_role;

-- Update public RPC wrapper for owner/admin cancel/return restore or manual delivery deduction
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
begin
  select * into v_order from public.orders where id = p_order_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Order not found.');
  end if;

  if not exists (
    select 1 from public.shops s
    where s.id = v_order.shop_id
      and (s.owner_id = auth.uid() or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  ) then
    raise exception 'Forbidden: only the store owner or admin can update order stock.';
  end if;

  return public.deduct_order_stock_internal(
    p_order_id,
    p_restore,
    case when p_restore then 'order_returned_restore' else 'online_order_delivered' end
  );
end;
$$;

revoke all on function public.deduct_order_stock(uuid, boolean) from public, anon;
grant execute on function public.deduct_order_stock(uuid, boolean) to authenticated, service_role;

-- 8. Trigger: automatically deduct stock in real-time when an order is placed (idempotent)
--    and restore stock automatically when a deducted order is cancelled.
create or replace function public.trg_order_stock_sync()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.status::text <> 'cancelled' and not coalesce(new.stock_deducted, false) then
      perform public.deduct_order_stock_internal(new.id, false, 'online_order');
    end if;
  elsif tg_op = 'UPDATE' then
    if old.status::text <> 'cancelled'
       and new.status::text = 'cancelled'
       and coalesce(new.stock_deducted, false)
       and not coalesce(new.stock_restored, false)
    then
      perform public.deduct_order_stock_internal(new.id, true, 'order_cancelled_restore');
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_order_realtime_stock on public.orders;
create trigger trg_order_realtime_stock
  after insert or update of status on public.orders
  for each row execute function public.trg_order_stock_sync();

-- 9. Enable Supabase Realtime (`postgres_changes`) on public.products and public.stock_logs
do $$ begin
  alter publication supabase_realtime add table public.products;
exception when duplicate_object then null; when undefined_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.stock_logs;
exception when duplicate_object then null; when undefined_object then null; end $$;
