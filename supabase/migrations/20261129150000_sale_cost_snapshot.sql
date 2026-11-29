-- Capture historical product cost at the moment a sale is confirmed.
-- Keep cost data in a separately permissioned table: sales readers must not see costs.
-- Existing confirmed sales remain without snapshots because their historical cost is unknown.
begin;

insert into public.permissions
  (permission_key, module_key, action_key, label_fa, description_fa, is_sensitive)
values
  ('finance.costs.read', 'finance', 'costs_read', 'مشاهده بهای تمام‌شده', 'مشاهده بهای تمام‌شده تاریخی اقلام فروش', true)
on conflict (permission_key) do nothing;

insert into public.role_permissions (business_id, role_id, permission_key)
select r.business_id, r.id, 'finance.costs.read'
from public.roles r
where r.is_system and r.role_key in ('owner', 'admin')
on conflict do nothing;

create table public.sale_item_cost_snapshots (
  sale_item_id uuid primary key references public.sale_items(id) on delete restrict,
  business_id uuid not null references public.businesses(id) on delete cascade,
  unit_cost numeric(18,2) not null check (unit_cost >= 0),
  captured_at timestamptz not null default now()
);

create index sale_item_cost_snapshots_business_idx
  on public.sale_item_cost_snapshots (business_id, captured_at desc);

alter table public.sale_item_cost_snapshots enable row level security;

create policy sale_item_cost_snapshots_select_authorized
  on public.sale_item_cost_snapshots
  for select to authenticated
  using (
    exists (
      select 1
      from public.sale_items si
      join public.sales s
        on s.business_id = si.business_id and s.id = si.sale_id
      where si.id = sale_item_cost_snapshots.sale_item_id
        and si.business_id = sale_item_cost_snapshots.business_id
        and s.status = 'confirmed'
        and (select private.has_business_permission(
          s.business_id, 'finance.costs.read', s.branch_id
        ))
    )
  );

revoke all on public.sale_item_cost_snapshots from public, anon, authenticated;
grant select on public.sale_item_cost_snapshots to authenticated;

create or replace function private.capture_sale_item_cost_snapshot()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'draft' and new.status = 'confirmed' then
    insert into public.sale_item_cost_snapshots
      (sale_item_id, business_id, unit_cost, captured_at)
    select si.id, si.business_id, p.purchase_price, now()
    from public.sale_items si
    join public.products p
      on p.business_id = si.business_id and p.id = si.product_id
    where si.business_id = new.business_id
      and si.sale_id = new.id
    on conflict (sale_item_id) do nothing;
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

create or replace function private.guard_confirmed_sale_item_cost_snapshot()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.sale_items si
    join public.sales s
      on s.business_id = si.business_id and s.id = si.sale_id
    where si.id = old.sale_item_id
      and si.business_id = old.business_id
      and s.status = 'confirmed'
  ) then
    raise exception 'Confirmed sale cost snapshots are immutable'
      using errcode = '23514';
  end if;
  return old;
end;
$$;

revoke all on function private.guard_confirmed_sale_item_cost_snapshot()
  from public, anon, authenticated;

create trigger sale_item_cost_snapshots_immutable
  before update or delete on public.sale_item_cost_snapshots
  for each row
  execute function private.guard_confirmed_sale_item_cost_snapshot();

commit;
