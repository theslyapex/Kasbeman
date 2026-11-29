-- Capture historical product cost at the moment a sale is confirmed.
-- Existing confirmed sales remain NULL because their historical cost is unknown.
begin;

alter table public.sale_items
  add column unit_cost_snapshot numeric(18,2);

alter table public.sale_items
  add constraint sale_items_unit_cost_snapshot_nonnegative
  check (unit_cost_snapshot is null or unit_cost_snapshot >= 0);

create or replace function private.capture_sale_item_cost_snapshot()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'draft' and new.status = 'confirmed' then
    update public.sale_items si
    set unit_cost_snapshot = p.purchase_price
    from public.products p
    where si.business_id = new.business_id
      and si.sale_id = new.id
      and p.business_id = si.business_id
      and p.id = si.product_id;
  end if;
  return new;
end;
$$;

revoke all on function private.capture_sale_item_cost_snapshot()
  from public, anon, authenticated;

create trigger sales_capture_item_cost_before_confirmation
  before update of status on public.sales
  for each row
  when (old.status = 'draft' and new.status = 'confirmed')
  execute function private.capture_sale_item_cost_snapshot();

create or replace function private.guard_confirmed_sale_item_cost()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.unit_cost_snapshot is distinct from new.unit_cost_snapshot
     and exists (
       select 1
       from public.sales s
       where s.business_id = old.business_id
         and s.id = old.sale_id
         and s.status = 'confirmed'
     ) then
    raise exception 'Confirmed sale cost snapshots are immutable'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function private.guard_confirmed_sale_item_cost()
  from public, anon, authenticated;

create trigger sale_items_guard_confirmed_cost
  before update of unit_cost_snapshot on public.sale_items
  for each row
  execute function private.guard_confirmed_sale_item_cost();

commit;
