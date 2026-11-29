-- Atomic creation of a purchase order and its immutable product snapshots.
begin;

create or replace function public.create_purchase_order_draft(
  p_business_id uuid,
  p_branch_id uuid,
  p_warehouse_id uuid,
  p_supplier_id uuid,
  p_order_number text,
  p_items jsonb,
  p_order_date date default current_date,
  p_expected_at date default null,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_order_id uuid;
  v_count integer;
  v_valid_count integer;
  v_subtotal numeric(18,2);
  v_order_number text := nullif(btrim(p_order_number), '');
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if v_order_number is null or char_length(v_order_number) > 48
     or p_order_date is null
     or (p_expected_at is not null and p_expected_at < p_order_date)
     or p_items is null or jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'Invalid purchase order details' using errcode = '22023';
  end if;
  if exists (
    select 1
    from jsonb_to_recordset(p_items) as i(product_id uuid, quantity numeric, unit_cost numeric)
    where i.product_id is null or i.quantity is null or i.quantity <= 0
       or i.unit_cost is null or i.unit_cost < 0
  ) then
    raise exception 'Invalid purchase order line' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_items)
      as i(product_id uuid, quantity numeric, unit_cost numeric)
    group by i.product_id having count(*) > 1
  ) then
    raise exception 'Duplicate product in purchase order' using errcode = '22023';
  end if;
  if not (select private.has_business_permission(
    p_business_id, 'purchasing.orders.manage', p_branch_id
  )) then
    raise exception 'Insufficient permission to create purchase order' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.suppliers s
    where s.business_id = p_business_id and s.id = p_supplier_id and s.status = 'active'
  ) then
    raise exception 'Supplier is unavailable' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.warehouses w
    where w.business_id = p_business_id and w.branch_id = p_branch_id
      and w.id = p_warehouse_id and w.status = 'active'
  ) then
    raise exception 'Destination warehouse is unavailable' using errcode = '22023';
  end if;

  select count(*), coalesce(sum(round(i.quantity * i.unit_cost, 2)), 0)::numeric(18,2)
  into v_valid_count, v_subtotal
  from jsonb_to_recordset(p_items) as i(product_id uuid, quantity numeric, unit_cost numeric)
  join public.products p
    on p.business_id = p_business_id and p.id = i.product_id
   and p.status = 'active' and p.product_type = 'goods';
  select count(*) into v_count
  from jsonb_to_recordset(p_items) as i(product_id uuid, quantity numeric, unit_cost numeric);
  if v_count <> v_valid_count then
    raise exception 'One or more products are unavailable or are not goods' using errcode = '22023';
  end if;

  insert into public.purchase_orders (
    business_id, branch_id, warehouse_id, supplier_id, order_number,
    order_date, expected_at, subtotal, notes, created_by
  ) values (
    p_business_id, p_branch_id, p_warehouse_id, p_supplier_id, v_order_number,
    p_order_date, p_expected_at, v_subtotal, nullif(btrim(p_notes), ''), v_user_id
  ) returning id into v_order_id;

  insert into public.purchase_order_items (
    business_id, purchase_order_id, product_id, product_name_snapshot,
    sku_snapshot, quantity, unit_cost, line_total
  )
  select p_business_id, v_order_id, p.id, p.name, p.sku,
    i.quantity, i.unit_cost, round(i.quantity * i.unit_cost, 2)
  from jsonb_to_recordset(p_items) as i(product_id uuid, quantity numeric, unit_cost numeric)
  join public.products p
    on p.business_id = p_business_id and p.id = i.product_id
   and p.status = 'active' and p.product_type = 'goods';

  return v_order_id;
end;
$$;

revoke all on function public.create_purchase_order_draft(uuid,uuid,uuid,uuid,text,jsonb,date,date,text)
  from public, anon, authenticated;
grant execute on function public.create_purchase_order_draft(uuid,uuid,uuid,uuid,text,jsonb,date,date,text)
  to authenticated;

commit;
