-- ============================================================================
-- SnapOrder — Safe Anonymous Order Tracking Lookup RPC (`lookup_order_by_code`)
-- Safe & idempotent: run once in Supabase Dashboard -> SQL Editor.
--
-- Security model:
--   - Keeps public.orders locked down (no open anonymous SELECT policy needed).
--   - Returns ONLY safe order tracking fields (no customer_address or private data).
--   - Never runs ILIKE on UUID columns.
--   - Parameterized SQL with locked search_path = public.
-- ============================================================================

create or replace function public.lookup_order_by_code(
  p_query text default null,
  p_phone text default null
)
returns table (
  id uuid,
  order_code text,
  group_order_id text,
  shop_id uuid,
  store_name text,
  store_slug text,
  status text,
  payment_method text,
  payment_status text,
  utr_number text,
  fulfillment_type text,
  table_number text,
  items jsonb,
  subtotal numeric,
  delivery_fee numeric,
  loyalty_discount numeric,
  total_amount numeric,
  created_at timestamptz,
  updated_at timestamptz,
  receipt_url text,
  receipt_expired boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_query text := btrim(regexp_replace(btrim(coalesce(p_query, '')), '^#+', ''));
  v_phone text := right(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), 10);
  v_has_phone boolean := length(v_phone) = 10;
  v_uuid uuid := null;
  v_like text;
begin
  if not v_has_phone and length(v_query) < 3 then
    return;
  end if;

  if v_query ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    v_uuid := v_query::uuid;
  end if;

  v_like := '%' || replace(replace(replace(v_query, '!', '!!'), '%', '!%'), '_', '!_') || '%';

  return query
  select
    o.id,
    o.order_code,
    o.group_order_id,
    o.shop_id,
    s.name as store_name,
    s.slug as store_slug,
    o.status::text,
    o.payment_method::text,
    o.payment_status::text,
    o.utr_number,
    o.fulfillment_type::text,
    o.table_number,
    o.items,
    o.subtotal,
    o.delivery_fee,
    o.loyalty_discount,
    o.total_amount,
    o.created_at,
    o.updated_at,
    o.receipt_url,
    coalesce(o.receipt_expired, false) as receipt_expired
  from public.orders o
  left join public.shops s on s.id = o.shop_id
  where
    (not v_has_phone or right(regexp_replace(coalesce(o.customer_phone, ''), '[^0-9]', '', 'g'), 10) = v_phone)
    and (
      v_query = ''
      or (v_uuid is not null and o.id = v_uuid)
      or (v_uuid is null and o.order_code ilike v_like escape '!')
      or (v_uuid is null and coalesce(o.group_order_id, '') ilike v_like escape '!')
    )
  order by
    case
      when v_uuid is not null and o.id = v_uuid then 0
      when v_query <> '' and lower(o.order_code) = lower(v_query) then 0
      when v_query <> '' and lower(coalesce(o.group_order_id, '')) = lower(v_query) then 1
      else 2
    end,
    o.created_at desc
  limit 40;
end;
$$;

revoke all on function public.lookup_order_by_code(text, text) from public;
grant execute on function public.lookup_order_by_code(text, text) to anon, authenticated;
