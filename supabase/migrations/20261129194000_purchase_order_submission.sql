-- Controlled transition from editable draft to an ordered purchase.
begin;

create or replace function public.submit_purchase_order(p_purchase_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_order public.purchase_orders%rowtype;
  v_item_count integer;
  v_subtotal numeric(18,2);
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select po.* into v_order
  from public.purchase_orders po
  where po.id = p_purchase_order_id
  for update;
  if not found then
    raise exception 'Purchase order not found' using errcode = 'P0002';
  end if;
  if v_order.status <> 'draft' then
    raise exception 'Only draft purchase orders can be submitted' using errcode = '22023';
  end if;
  if not (select private.has_business_permission(
    v_order.business_id, 'purchasing.orders.manage', v_order.branch_id
  )) then
    raise exception 'Insufficient permission to submit purchase order' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.suppliers s
    where s.business_id = v_order.business_id
      and s.id = v_order.supplier_id and s.status = 'active'
  ) then
    raise exception 'Supplier is unavailable' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.warehouses w
    where w.business_id = v_order.business_id
      and w.branch_id = v_order.branch_id
      and w.id = v_order.warehouse_id and w.status = 'active'
  ) then
    raise exception 'Destination warehouse is unavailable' using errcode = '22023';
  end if;

  select count(*), coalesce(sum(poi.line_total), 0)::numeric(18,2)
  into v_item_count, v_subtotal
  from public.purchase_order_items poi
  join public.products p
    on p.business_id = poi.business_id and p.id = poi.product_id
  where poi.business_id = v_order.business_id
    and poi.purchase_order_id = v_order.id
    and p.status = 'active' and p.product_type = 'goods';
  if v_item_count = 0 or exists (
    select 1
    from public.purchase_order_items poi
    left join public.products p
      on p.business_id = poi.business_id and p.id = poi.product_id
    where poi.business_id = v_order.business_id
      and poi.purchase_order_id = v_order.id
      and (p.id is null or p.status <> 'active' or p.product_type <> 'goods')
  ) then
    raise exception 'Purchase order must contain active goods' using errcode = '22023';
  end if;

  update public.purchase_orders
  set status = 'ordered', subtotal = v_subtotal,
      ordered_at = now(), updated_at = now()
  where business_id = v_order.business_id and id = v_order.id;
end;
$$;

revoke all on function public.submit_purchase_order(uuid) from public, anon, authenticated;
grant execute on function public.submit_purchase_order(uuid) to authenticated;

commit;
