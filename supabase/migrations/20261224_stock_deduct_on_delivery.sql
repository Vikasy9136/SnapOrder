-- ============================================================================
-- SnapOrder — Deduct Stock ONLY When Order Is Marked 'delivered'
-- Safe & idempotent: run once in Supabase Dashboard -> SQL Editor.
-- ============================================================================

-- 1. Ensure idempotency flags exist on public.orders
alter table public.orders
  add column if not exists stock_deducted boolean not null default false,
  add column if not exists stock_restored boolean not null default false;

-- 2. Extend stock_logs reason check with delivery & return/restock reasons
do $$ begin
  alter table public.stock_logs
    drop constraint if exists stock_logs_reason_check;
  alter table public.stock_logs
    add constraint stock_logs_reason_check
    check (
      reason in (
        'online_order',
        'online_order_delivered',
        'order_cancelled_restore',
        'order_returned_restore',
        'offline_sale',
        'restock',
        'manual_adjustment'
      )
    );
exception when undefined_table then null; end $$;

-- 3. Update adjust_product_stock to accept the new reason values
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

-- 4. Atomic Delivery Deduction & Post-Delivery Return Restore RPC
--    - Only runs when order status is marked 'delivered' (p_restore = false)
--    - Only restores stock if stock_deducted = true and stock_restored = false (p_restore = true)
--    - Owner/admin only (anon checkout no longer deducts stock on order placement)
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

  -- Strictly authorize store owner or super admin
  if not exists (
    select 1 from public.shops s
    where s.id = v_order.shop_id
      and (s.owner_id = auth.uid() or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  ) then
    raise exception 'Forbidden: only the store owner or admin can update order stock.';
  end if;

  -- Idempotency guards
  if not p_restore and coalesce(v_order.stock_deducted, false) then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'already_deducted');
  end if;

  if not p_restore and v_order.status <> 'delivered' then
    return jsonb_build_object('ok', true, 'skipped', true, 'reason', 'order_not_delivered');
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
        'order_returned_restore',
        'Returned Order #' || coalesce(v_order.order_code, v_order.id::text)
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
        'online_order_delivered',
        'Order #' || coalesce(v_order.order_code, v_order.id::text)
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

revoke all on function public.deduct_order_stock(uuid, boolean) from public, anon;
grant execute on function public.deduct_order_stock(uuid, boolean) to authenticated, service_role;
