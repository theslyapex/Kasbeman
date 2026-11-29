-- Kasbeman suppliers and purchasing core.
-- Canonical migration only; do not apply to production without explicit approval.
begin;

insert into public.permissions
  (permission_key, module_key, action_key, label_fa, description_fa, is_sensitive)
values
  ('suppliers.read', 'suppliers', 'read', 'مشاهده تأمین‌کنندگان', 'مشاهده پرونده تأمین‌کنندگان کسب‌وکار', false),
  ('suppliers.manage', 'suppliers', 'manage', 'مدیریت تأمین‌کنندگان', 'ایجاد و ویرایش تأمین‌کنندگان', true),
  ('purchasing.orders.read', 'purchasing', 'orders_read', 'مشاهده سفارش‌های خرید', 'مشاهده سفارش‌ها و سوابق خرید', false),
  ('purchasing.orders.manage', 'purchasing', 'orders_manage', 'مدیریت سفارش خرید', 'ثبت و ویرایش سفارش‌های خرید', true),
  ('purchasing.receive', 'purchasing', 'receive', 'تأیید دریافت خرید', 'ثبت دریافت کالا و ورود موجودی به انبار', true)
on conflict (permission_key) do nothing;

insert into public.role_permissions (business_id, role_id, permission_key)
select r.business_id, r.id, p.permission_key
from public.roles r
cross join public.permissions p
where r.is_system and r.role_key in ('owner', 'admin')
  and p.permission_key in (
    'suppliers.read', 'suppliers.manage',
    'purchasing.orders.read', 'purchasing.orders.manage', 'purchasing.receive'
  )
on conflict do nothing;

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  legal_name text,
  national_id text,
  phone text,
  email text,
  address text,
  notes text,
  status text not null default 'active',
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint suppliers_name_length check (char_length(btrim(name)) between 2 and 180),
  constraint suppliers_status_check check (status in ('active', 'archived')),
  constraint suppliers_email_length check (email is null or char_length(email) <= 254),
  constraint suppliers_business_id_id_unique unique (business_id, id)
);
create index suppliers_business_status_name_idx
  on public.suppliers (business_id, status, name);
create unique index suppliers_business_national_id_unique
  on public.suppliers (business_id, national_id)
  where national_id is not null and btrim(national_id) <> '';

create table public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  branch_id uuid not null,
  warehouse_id uuid not null,
  supplier_id uuid not null,
  order_number text not null,
  status text not null default 'draft',
  order_date date not null default current_date,
  expected_at date,
  subtotal numeric(18,2) not null default 0,
  notes text,
  created_by uuid not null references auth.users(id) on delete restrict,
  ordered_at timestamptz,
  received_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint purchase_orders_number_length check (char_length(btrim(order_number)) between 1 and 48),
  constraint purchase_orders_status_check check (status in ('draft', 'ordered', 'partially_received', 'received', 'cancelled')),
  constraint purchase_orders_subtotal_nonnegative check (subtotal >= 0),
  constraint purchase_orders_expected_after_order check (expected_at is null or expected_at >= order_date),
  constraint purchase_orders_business_id_id_unique unique (business_id, id),
  constraint purchase_orders_number_unique unique (business_id, order_number),
  constraint purchase_orders_supplier_fkey foreign key (business_id, supplier_id)
    references public.suppliers (business_id, id) on delete restrict,
  constraint purchase_orders_warehouse_fkey foreign key (business_id, branch_id, warehouse_id)
    references public.warehouses (business_id, branch_id, id) on delete restrict
);
create index purchase_orders_business_branch_created_idx
  on public.purchase_orders (business_id, branch_id, created_at desc);
create index purchase_orders_business_supplier_date_idx
  on public.purchase_orders (business_id, supplier_id, order_date desc);
create index purchase_orders_business_status_date_idx
  on public.purchase_orders (business_id, status, order_date desc);

create table public.purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  purchase_order_id uuid not null,
  product_id uuid not null,
  product_name_snapshot text not null,
  sku_snapshot text,
  quantity numeric(18,3) not null,
  unit_cost numeric(18,2) not null,
  line_total numeric(18,2) not null,
  received_quantity numeric(18,3) not null default 0,
  created_at timestamptz not null default now(),
  constraint purchase_order_items_quantity_positive check (quantity > 0),
  constraint purchase_order_items_received_range check (received_quantity >= 0 and received_quantity <= quantity),
  constraint purchase_order_items_cost_nonnegative check (unit_cost >= 0 and line_total = round(quantity * unit_cost, 2)),
  constraint purchase_order_items_name_length check (char_length(btrim(product_name_snapshot)) between 1 and 180),
  constraint purchase_order_items_order_fkey foreign key (business_id, purchase_order_id)
    references public.purchase_orders (business_id, id) on delete cascade,
  constraint purchase_order_items_product_fkey foreign key (business_id, product_id)
    references public.products (business_id, id) on delete restrict,
  constraint purchase_order_items_business_id_id_unique unique (business_id, id)
);
create index purchase_order_items_order_idx
  on public.purchase_order_items (business_id, purchase_order_id);
create index purchase_order_items_product_idx
  on public.purchase_order_items (business_id, product_id);

create table public.purchase_receipts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  purchase_order_id uuid not null,
  idempotency_key uuid not null,
  note text,
  received_by uuid not null references auth.users(id) on delete restrict,
  received_at timestamptz not null default now(),
  constraint purchase_receipts_business_id_id_unique unique (business_id, id),
  constraint purchase_receipts_idempotency_unique unique (business_id, idempotency_key),
  constraint purchase_receipts_order_fkey foreign key (business_id, purchase_order_id)
    references public.purchase_orders (business_id, id) on delete restrict
);
create index purchase_receipts_order_date_idx
  on public.purchase_receipts (business_id, purchase_order_id, received_at desc);

create table public.purchase_receipt_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  receipt_id uuid not null,
  purchase_order_item_id uuid not null,
  product_id uuid not null,
  quantity numeric(18,3) not null,
  constraint purchase_receipt_items_quantity_positive check (quantity > 0),
  constraint purchase_receipt_items_receipt_fkey foreign key (business_id, receipt_id)
    references public.purchase_receipts (business_id, id) on delete restrict,
  constraint purchase_receipt_items_order_item_fkey foreign key (business_id, purchase_order_item_id)
    references public.purchase_order_items (business_id, id) on delete restrict,
  constraint purchase_receipt_items_product_fkey foreign key (business_id, product_id)
    references public.products (business_id, id) on delete restrict,
  constraint purchase_receipt_items_receipt_item_unique unique (business_id, receipt_id, purchase_order_item_id)
);
create index purchase_receipt_items_order_item_idx
  on public.purchase_receipt_items (business_id, purchase_order_item_id);

alter table public.suppliers enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.purchase_order_items enable row level security;
alter table public.purchase_receipts enable row level security;
alter table public.purchase_receipt_items enable row level security;

create policy suppliers_select_authorized on public.suppliers
  for select to authenticated
  using ((select private.has_business_permission(business_id, 'suppliers.read', null)));
create policy suppliers_insert_authorized on public.suppliers
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (select private.has_business_permission(business_id, 'suppliers.manage', null))
  );
create policy suppliers_update_authorized on public.suppliers
  for update to authenticated
  using ((select private.has_business_permission(business_id, 'suppliers.manage', null)))
  with check ((select private.has_business_permission(business_id, 'suppliers.manage', null)));

create policy purchase_orders_select_authorized on public.purchase_orders
  for select to authenticated
  using ((select private.has_business_permission(business_id, 'purchasing.orders.read', branch_id)));
create policy purchase_orders_insert_draft_authorized on public.purchase_orders
  for insert to authenticated
  with check (
    status = 'draft' and created_by = (select auth.uid())
    and (select private.has_business_permission(business_id, 'purchasing.orders.manage', branch_id))
  );
create policy purchase_orders_update_draft_authorized on public.purchase_orders
  for update to authenticated
  using (
    status = 'draft'
    and (select private.has_business_permission(business_id, 'purchasing.orders.manage', branch_id))
  )
  with check (
    status = 'draft'
    and (select private.has_business_permission(business_id, 'purchasing.orders.manage', branch_id))
  );

create policy purchase_order_items_select_authorized on public.purchase_order_items
  for select to authenticated
  using (exists (
    select 1 from public.purchase_orders po
    where po.business_id = purchase_order_items.business_id
      and po.id = purchase_order_items.purchase_order_id
      and (select private.has_business_permission(po.business_id, 'purchasing.orders.read', po.branch_id))
  ));
create policy purchase_order_items_insert_draft_authorized on public.purchase_order_items
  for insert to authenticated
  with check (exists (
    select 1 from public.purchase_orders po
    where po.business_id = purchase_order_items.business_id
      and po.id = purchase_order_items.purchase_order_id
      and po.status = 'draft'
      and (select private.has_business_permission(po.business_id, 'purchasing.orders.manage', po.branch_id))
  ));
create policy purchase_order_items_update_draft_authorized on public.purchase_order_items
  for update to authenticated
  using (exists (
    select 1 from public.purchase_orders po
    where po.business_id = purchase_order_items.business_id
      and po.id = purchase_order_items.purchase_order_id
      and po.status = 'draft'
      and (select private.has_business_permission(po.business_id, 'purchasing.orders.manage', po.branch_id))
  ))
  with check (exists (
    select 1 from public.purchase_orders po
    where po.business_id = purchase_order_items.business_id
      and po.id = purchase_order_items.purchase_order_id
      and po.status = 'draft'
      and (select private.has_business_permission(po.business_id, 'purchasing.orders.manage', po.branch_id))
  ));
create policy purchase_order_items_delete_draft_authorized on public.purchase_order_items
  for delete to authenticated
  using (exists (
    select 1 from public.purchase_orders po
    where po.business_id = purchase_order_items.business_id
      and po.id = purchase_order_items.purchase_order_id
      and po.status = 'draft'
      and (select private.has_business_permission(po.business_id, 'purchasing.orders.manage', po.branch_id))
  ));

create policy purchase_receipts_select_authorized on public.purchase_receipts
  for select to authenticated
  using (exists (
    select 1 from public.purchase_orders po
    where po.business_id = purchase_receipts.business_id
      and po.id = purchase_receipts.purchase_order_id
      and (select private.has_business_permission(po.business_id, 'purchasing.orders.read', po.branch_id))
  ));
create policy purchase_receipt_items_select_authorized on public.purchase_receipt_items
  for select to authenticated
  using (exists (
    select 1
    from public.purchase_receipts pr
    join public.purchase_orders po
      on po.business_id = pr.business_id and po.id = pr.purchase_order_id
    where pr.business_id = purchase_receipt_items.business_id
      and pr.id = purchase_receipt_items.receipt_id
      and (select private.has_business_permission(po.business_id, 'purchasing.orders.read', po.branch_id))
  ));

-- Receipt posting is atomic and idempotent. Stock movements are grouped by product
-- per receipt so the stock ledger's reference uniqueness remains valid.
create or replace function public.receive_purchase_order(
  p_purchase_order_id uuid,
  p_idempotency_key uuid,
  p_items jsonb,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_order public.purchase_orders%rowtype;
  v_receipt_id uuid;
  v_existing public.purchase_receipts%rowtype;
  v_count integer;
  v_valid_count integer;
  v_item record;
  v_note text := nullif(btrim(p_note), '');
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_idempotency_key is null or p_items is null
     or jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'A receipt key and at least one receipt line are required' using errcode = '22023';
  end if;
  if exists (
    select 1
    from jsonb_to_recordset(p_items) as i(purchase_order_item_id uuid, quantity numeric)
    where i.purchase_order_item_id is null or i.quantity is null or i.quantity <= 0
  ) then
    raise exception 'Invalid receipt line' using errcode = '22023';
  end if;

  select po.* into v_order
  from public.purchase_orders po
  where po.id = p_purchase_order_id
  for update;
  if not found then
    raise exception 'Purchase order not found' using errcode = 'P0002';
  end if;
  if v_order.status not in ('ordered', 'partially_received') then
    raise exception 'Only ordered purchases can be received' using errcode = '22023';
  end if;
  if not (select private.has_business_permission(
    v_order.business_id, 'purchasing.receive', v_order.branch_id
  )) or not (select private.has_business_permission(
    v_order.business_id, 'inventory.stock.manage', v_order.branch_id
  )) then
    raise exception 'Insufficient permission to receive stock' using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_order.business_id::text || ':' || p_idempotency_key::text, 0)
  );
  select pr.* into v_existing
  from public.purchase_receipts pr
  where pr.business_id = v_order.business_id
    and pr.idempotency_key = p_idempotency_key
  for update;
  if found then
    if v_existing.purchase_order_id <> v_order.id
       or v_existing.note is distinct from v_note then
      raise exception 'Idempotency key was already used for a different receipt' using errcode = '22023';
    end if;
    select count(*) into v_count from public.purchase_receipt_items
      where business_id = v_order.business_id and receipt_id = v_existing.id;
    select count(*) into v_valid_count
    from jsonb_to_recordset(p_items) as i(purchase_order_item_id uuid, quantity numeric)
    join public.purchase_receipt_items ri
      on ri.business_id = v_order.business_id
     and ri.receipt_id = v_existing.id
     and ri.purchase_order_item_id = i.purchase_order_item_id
     and ri.quantity = i.quantity;
    if v_count <> jsonb_array_length(p_items) or v_valid_count <> v_count then
      raise exception 'Idempotency key payload does not match the original receipt' using errcode = '22023';
    end if;
    return v_existing.id;
  end if;

  select count(*) into v_count
  from jsonb_to_recordset(p_items) as i(purchase_order_item_id uuid, quantity numeric);
  select count(*) into v_valid_count
  from jsonb_to_recordset(p_items) as i(purchase_order_item_id uuid, quantity numeric)
  join public.purchase_order_items poi
    on poi.business_id = v_order.business_id
   and poi.purchase_order_id = v_order.id
   and poi.id = i.purchase_order_item_id
  where i.quantity <= poi.quantity - poi.received_quantity;
  if v_count <> v_valid_count then
    raise exception 'Receipt exceeds outstanding quantity or references another order' using errcode = '23514';
  end if;
  if exists (
    select 1
    from jsonb_to_recordset(p_items) as i(purchase_order_item_id uuid, quantity numeric)
    group by i.purchase_order_item_id
    having count(*) > 1
  ) then
    raise exception 'Duplicate purchase order item in receipt' using errcode = '22023';
  end if;

  insert into public.purchase_receipts
    (business_id, purchase_order_id, idempotency_key, note, received_by)
  values (v_order.business_id, v_order.id, p_idempotency_key, v_note, v_user_id)
  returning id into v_receipt_id;

  insert into public.purchase_receipt_items
    (business_id, receipt_id, purchase_order_item_id, product_id, quantity)
  select v_order.business_id, v_receipt_id, poi.id, poi.product_id, i.quantity
  from jsonb_to_recordset(p_items) as i(purchase_order_item_id uuid, quantity numeric)
  join public.purchase_order_items poi
    on poi.business_id = v_order.business_id and poi.id = i.purchase_order_item_id;

  update public.purchase_order_items poi
  set received_quantity = poi.received_quantity + i.quantity
  from jsonb_to_recordset(p_items) as i(purchase_order_item_id uuid, quantity numeric)
  where poi.business_id = v_order.business_id
    and poi.purchase_order_id = v_order.id
    and poi.id = i.purchase_order_item_id;

  insert into public.stock_movements (
    business_id, movement_type, product_id, quantity,
    to_branch_id, to_warehouse_id, reference_type, reference_id, note, created_by
  )
  select v_order.business_id, 'in', ri.product_id, sum(ri.quantity),
    v_order.branch_id, v_order.warehouse_id, 'purchase_receipt', v_receipt_id,
    coalesce(v_note, 'دریافت سفارش خرید ' || v_order.order_number), v_user_id
  from public.purchase_receipt_items ri
  where ri.business_id = v_order.business_id and ri.receipt_id = v_receipt_id
  group by ri.product_id;

  update public.purchase_orders po
  set status = case
        when not exists (
          select 1 from public.purchase_order_items poi
          where poi.business_id = po.business_id and poi.purchase_order_id = po.id
            and poi.received_quantity < poi.quantity
        ) then 'received'
        else 'partially_received'
      end,
      received_at = case
        when not exists (
          select 1 from public.purchase_order_items poi
          where poi.business_id = po.business_id and poi.purchase_order_id = po.id
            and poi.received_quantity < poi.quantity
        ) then now()
        else null
      end,
      updated_at = now()
  where po.business_id = v_order.business_id and po.id = v_order.id;

  return v_receipt_id;
end;
$$;

revoke all on function public.receive_purchase_order(uuid, uuid, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.receive_purchase_order(uuid, uuid, jsonb, text)
  to authenticated;

revoke all on table public.suppliers, public.purchase_orders, public.purchase_order_items,
  public.purchase_receipts, public.purchase_receipt_items from anon, authenticated;
grant select, insert on public.suppliers to authenticated;
grant update (name, legal_name, national_id, phone, email, address, notes, status)
  on public.suppliers to authenticated;
grant select, insert, update on public.purchase_orders to authenticated;
grant select, insert, update, delete on public.purchase_order_items to authenticated;
grant select on public.purchase_receipts, public.purchase_receipt_items to authenticated;

commit;
