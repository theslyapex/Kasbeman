-- Kasbeman accounting ledger core.
-- Double-entry journal foundation; not applied to production by this change.
-- Depends on the canonical identity/RBAC foundation.

begin;

insert into public.permissions
  (permission_key, module_key, action_key, label_fa, description_fa, is_sensitive)
values
  ('finance.accounts.read', 'finance', 'accounts_read', 'مشاهده سرفصل‌های حساب', 'مشاهده کدینگ حسابداری کسب‌وکار', false),
  ('finance.accounts.manage', 'finance', 'accounts_manage', 'مدیریت سرفصل‌های حساب', 'ایجاد و ویرایش حساب‌های غیرسیستمی', true),
  ('finance.journals.read', 'finance', 'journals_read', 'مشاهده اسناد حسابداری', 'مشاهده اسناد و گردش حساب‌ها', true),
  ('finance.journals.manage', 'finance', 'journals_manage', 'مدیریت اسناد حسابداری', 'ایجاد و ویرایش پیش‌نویس اسناد', true),
  ('finance.journals.post', 'finance', 'journals_post', 'ثبت قطعی اسناد حسابداری', 'قطعی‌سازی اسناد متوازن حسابداری', true)
on conflict (permission_key) do nothing;

-- Manage/post permissions imply read access for the same module.
insert into public.role_permissions (business_id, role_id, permission_key)
select rp.business_id, rp.role_id, 'finance.accounts.read'
from public.role_permissions rp
where rp.permission_key = 'finance.accounts.manage'
on conflict do nothing;

insert into public.role_permissions (business_id, role_id, permission_key)
select rp.business_id, rp.role_id, 'finance.journals.read'
from public.role_permissions rp
where rp.permission_key in ('finance.journals.manage', 'finance.journals.post')
on conflict do nothing;

insert into public.role_permissions (business_id, role_id, permission_key)
select rp.business_id, rp.role_id, 'finance.accounts.read'
from public.role_permissions rp
where rp.permission_key in ('finance.journals.manage', 'finance.journals.post')
on conflict do nothing;

-- The protected system roles receive the newly introduced accounting capabilities.
insert into public.role_permissions (business_id, role_id, permission_key)
select r.business_id, r.id, p.permission_key
from public.roles r
join public.permissions p
  on p.permission_key in (
    'finance.accounts.read', 'finance.accounts.manage',
    'finance.journals.read', 'finance.journals.manage', 'finance.journals.post'
  )
where r.is_system and r.role_key in ('owner', 'admin')
on conflict do nothing;

create table public.accounting_accounts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  parent_id uuid,
  account_code text not null,
  name text not null,
  account_type text not null,
  normal_balance text not null,
  is_system boolean not null default false,
  is_active boolean not null default true,
  description text,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint accounting_accounts_type_check
    check (account_type in ('asset', 'liability', 'equity', 'revenue', 'expense')),
  constraint accounting_accounts_normal_balance_check
    check (
      (account_type in ('asset', 'expense') and normal_balance = 'debit')
      or (account_type in ('liability', 'equity', 'revenue') and normal_balance = 'credit')
    ),
  constraint accounting_accounts_code_format
    check (account_code ~ '^[0-9A-Za-z._-]{2,24}$'),
  constraint accounting_accounts_name_length
    check (char_length(btrim(name)) between 2 and 120),
  constraint accounting_accounts_description_length
    check (description is null or char_length(description) <= 500),
  constraint accounting_accounts_not_own_parent check (parent_id is null or parent_id <> id),
  constraint accounting_accounts_business_id_id_unique unique (business_id, id),
  constraint accounting_accounts_business_code_unique unique (business_id, account_code),
  constraint accounting_accounts_parent_fkey
    foreign key (business_id, parent_id)
    references public.accounting_accounts(business_id, id) on delete restrict
);

create index accounting_accounts_business_type_idx
  on public.accounting_accounts (business_id, account_type, account_code);
create index accounting_accounts_parent_idx
  on public.accounting_accounts (business_id, parent_id)
  where parent_id is not null;

create table public.accounting_journal_entries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  entry_number text not null,
  entry_date date not null default current_date,
  description text not null,
  status text not null default 'draft',
  source_type text,
  source_id uuid,
  created_by uuid not null references auth.users(id) on delete restrict,
  posted_by uuid references auth.users(id) on delete restrict,
  posted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint accounting_journal_entries_status_check check (status in ('draft', 'posted')),
  constraint accounting_journal_entries_number_length
    check (char_length(btrim(entry_number)) between 1 and 40),
  constraint accounting_journal_entries_description_length
    check (char_length(btrim(description)) between 2 and 1000),
  constraint accounting_journal_entries_source_type_length
    check (source_type is null or char_length(btrim(source_type)) between 2 and 40),
  constraint accounting_journal_entries_posted_shape
    check (
      (status = 'draft' and posted_by is null and posted_at is null)
      or (status = 'posted' and posted_by is not null and posted_at is not null)
    ),
  constraint accounting_journal_entries_business_id_id_unique unique (business_id, id),
  constraint accounting_journal_entries_number_unique unique (business_id, entry_number)
);

create index accounting_journal_entries_business_date_idx
  on public.accounting_journal_entries (business_id, entry_date desc, created_at desc);
create index accounting_journal_entries_business_status_idx
  on public.accounting_journal_entries (business_id, status, entry_date desc);
create index accounting_journal_entries_source_idx
  on public.accounting_journal_entries (business_id, source_type, source_id)
  where source_type is not null and source_id is not null;

create table public.accounting_journal_lines (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  journal_entry_id uuid not null,
  line_number integer not null,
  account_id uuid not null,
  description text,
  debit numeric(18,2) not null default 0,
  credit numeric(18,2) not null default 0,
  created_at timestamptz not null default now(),
  constraint accounting_journal_lines_line_number_check check (line_number between 1 and 100),
  constraint accounting_journal_lines_amount_check
    check (
      (debit > 0 and credit = 0)
      or (credit > 0 and debit = 0)
    ),
  constraint accounting_journal_lines_description_length
    check (description is null or char_length(description) <= 500),
  constraint accounting_journal_lines_entry_fkey
    foreign key (business_id, journal_entry_id)
    references public.accounting_journal_entries(business_id, id) on delete restrict,
  constraint accounting_journal_lines_account_fkey
    foreign key (business_id, account_id)
    references public.accounting_accounts(business_id, id) on delete restrict,
  constraint accounting_journal_lines_entry_line_unique
    unique (business_id, journal_entry_id, line_number)
);

create index accounting_journal_lines_entry_idx
  on public.accounting_journal_lines (business_id, journal_entry_id, line_number);
create index accounting_journal_lines_account_idx
  on public.accounting_journal_lines (business_id, account_id, created_at desc);

create table private.accounting_audit_log (
  id bigint generated always as identity primary key,
  business_id uuid not null,
  journal_entry_id uuid,
  actor_user_id uuid,
  entity_type text not null,
  entity_id uuid not null,
  event_type text not null,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now()
);
create index accounting_audit_business_created_idx
  on private.accounting_audit_log (business_id, created_at desc);
revoke all on table private.accounting_audit_log from public, anon, authenticated;
alter table private.accounting_audit_log enable row level security;

create or replace function private.seed_business_chart_of_accounts(
  p_business_id uuid,
  p_created_by uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $accounting$
begin
  insert into public.accounting_accounts
    (business_id, account_code, name, account_type, normal_balance, is_system, created_by)
  values
    (p_business_id, '1000', 'دارایی‌ها', 'asset', 'debit', true, p_created_by),
    (p_business_id, '2000', 'بدهی‌ها', 'liability', 'credit', true, p_created_by),
    (p_business_id, '3000', 'حقوق مالکانه', 'equity', 'credit', true, p_created_by),
    (p_business_id, '4000', 'درآمدها', 'revenue', 'credit', true, p_created_by),
    (p_business_id, '5000', 'هزینه‌ها', 'expense', 'debit', true, p_created_by)
  on conflict (business_id, account_code) do nothing;

  insert into public.accounting_accounts
    (business_id, parent_id, account_code, name, account_type, normal_balance, is_system, created_by)
  select p_business_id, parent.id, child.account_code, child.name,
         child.account_type, child.normal_balance, true, p_created_by
  from (values
    ('1010', 'صندوق و بانک', 'asset', 'debit', '1000'),
    ('1020', 'حساب‌های دریافتنی', 'asset', 'debit', '1000'),
    ('2010', 'حساب‌های پرداختنی', 'liability', 'credit', '2000'),
    ('3010', 'سرمایه', 'equity', 'credit', '3000'),
    ('4010', 'درآمد فروش', 'revenue', 'credit', '4000'),
    ('5010', 'هزینه‌های عمومی', 'expense', 'debit', '5000'),
    ('5020', 'هزینه خرید و تأمین', 'expense', 'debit', '5000')
  ) as child(account_code, name, account_type, normal_balance, parent_code)
  join public.accounting_accounts parent
    on parent.business_id = p_business_id
   and parent.account_code = child.parent_code
  on conflict (business_id, account_code) do nothing;
end;
$accounting$;
revoke all on function private.seed_business_chart_of_accounts(uuid, uuid) from public, anon, authenticated;

create or replace function private.seed_chart_after_business_creation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $accounting$
begin
  perform private.seed_business_chart_of_accounts(new.id, new.created_by);
  return new;
end;
$accounting$;
revoke all on function private.seed_chart_after_business_creation() from public, anon, authenticated;

create trigger businesses_seed_accounting_chart
  after insert on public.businesses
  for each row execute function private.seed_chart_after_business_creation();

-- Backfill chart of accounts for businesses created before this migration.
select private.seed_business_chart_of_accounts(b.id, b.created_by)
from public.businesses b;

create or replace function private.guard_accounting_account()
returns trigger
language plpgsql
set search_path = ''
as $accounting$
declare
  v_parent_type text;
  v_parent_active boolean;
begin
  if tg_op = 'INSERT' then
    -- Authenticated client inserts must be attributed to the active user.
    -- Trusted migration/seed execution may run without an end-user JWT.
    if (select auth.uid()) is not null
       and new.created_by is distinct from (select auth.uid()) then
      raise exception 'Accounting account creator must match the authenticated user'
        using errcode = '42501';
    end if;
  else
    if new.business_id is distinct from old.business_id
       or new.created_by is distinct from old.created_by
       or new.is_system is distinct from old.is_system then
      raise exception 'Accounting account ownership and system identity are immutable'
        using errcode = '55000';
    end if;

    if old.is_system and (
      new.account_code is distinct from old.account_code
      or new.name is distinct from old.name
      or new.account_type is distinct from old.account_type
      or new.normal_balance is distinct from old.normal_balance
      or new.is_active is distinct from old.is_active
    ) then
      raise exception 'System accounting accounts cannot be changed'
        using errcode = '55000';
    end if;

    if new.account_type is distinct from old.account_type and exists (
      select 1
      from public.accounting_journal_lines l
      join public.accounting_journal_entries e
        on e.business_id = l.business_id and e.id = l.journal_entry_id
      where l.business_id = old.business_id
        and l.account_id = old.id
        and e.status = 'posted'
    ) then
      raise exception 'An account used by posted journals cannot change its account type'
        using errcode = '55000';
    end if;
  end if;

  if new.parent_id is not null then
    -- Serialize hierarchy edits per business so concurrent moves cannot create a cycle.
    perform pg_advisory_xact_lock(hashtextextended(new.business_id::text, 0));

    select a.account_type, a.is_active
      into v_parent_type, v_parent_active
    from public.accounting_accounts a
    where a.business_id = new.business_id
      and a.id = new.parent_id
    for share;

    if not found or v_parent_active is distinct from true then
      raise exception 'Parent account must exist and be active in the same business'
        using errcode = '23503';
    end if;

    if v_parent_type is distinct from new.account_type then
      raise exception 'Parent and child accounts must have the same account type'
        using errcode = '23514';
    end if;

    if exists (
      with recursive ancestors(id, parent_id) as (
        select a.id, a.parent_id
        from public.accounting_accounts a
        where a.business_id = new.business_id and a.id = new.parent_id
        union all
        select parent.id, parent.parent_id
        from public.accounting_accounts parent
        join ancestors child on parent.id = child.parent_id
        where parent.business_id = new.business_id
      )
      select 1 from ancestors where id = new.id
    ) then
      raise exception 'Accounting account hierarchy cannot contain a cycle'
        using errcode = '23514';
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$accounting$;
revoke all on function private.guard_accounting_account() from public, anon, authenticated;

create trigger accounting_accounts_guard
  before insert or update on public.accounting_accounts
  for each row execute function private.guard_accounting_account();

create or replace function private.guard_accounting_journal_entry()
returns trigger
language plpgsql
set search_path = ''
as $accounting$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' or new.created_by is distinct from (select auth.uid()) then
      raise exception 'Journal entries must begin as drafts owned by the authenticated user'
        using errcode = '42501';
    end if;
    new.posted_by := null;
    new.posted_at := null;
    return new;
  end if;

  if old.status = 'posted' then
    raise exception 'Posted journal entries are immutable'
      using errcode = '55000';
  end if;

  if new.business_id is distinct from old.business_id
     or new.created_by is distinct from old.created_by
     or new.id is distinct from old.id then
    raise exception 'Journal entry ownership is immutable'
      using errcode = '55000';
  end if;

  if new.status = 'posted' then
    if new.entry_number is distinct from old.entry_number
       or new.entry_date is distinct from old.entry_date
       or new.description is distinct from old.description
       or new.source_type is distinct from old.source_type
       or new.source_id is distinct from old.source_id then
      raise exception 'Posting cannot modify journal entry content'
        using errcode = '55000';
    end if;
    new.posted_by := (select auth.uid());
    new.posted_at := now();
  else
    new.posted_by := null;
    new.posted_at := null;
  end if;

  new.updated_at := now();
  return new;
end;
$accounting$;
revoke all on function private.guard_accounting_journal_entry() from public, anon, authenticated;

create trigger accounting_journal_entries_guard
  before insert or update on public.accounting_journal_entries
  for each row execute function private.guard_accounting_journal_entry();

create or replace function private.guard_accounting_journal_line()
returns trigger
language plpgsql
set search_path = ''
as $accounting$
declare
  v_status text;
  v_active boolean;
begin
  if tg_op = 'DELETE' then
    select e.status into v_status
    from public.accounting_journal_entries e
    where e.business_id = old.business_id and e.id = old.journal_entry_id
    for update;
    if v_status is distinct from 'draft' then
      raise exception 'Lines of posted journal entries are immutable'
        using errcode = '55000';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' and (
    new.business_id is distinct from old.business_id
    or new.journal_entry_id is distinct from old.journal_entry_id
    or new.id is distinct from old.id
  ) then
    raise exception 'Journal line ownership is immutable'
      using errcode = '55000';
  end if;

  -- Serialize line mutations with journal posting. This prevents a concurrent
  -- insert/update from slipping in after the posting function checks the totals.
  select e.status into v_status
  from public.accounting_journal_entries e
  where e.business_id = new.business_id and e.id = new.journal_entry_id
  for update;
  if v_status is distinct from 'draft' then
    raise exception 'Only draft journal entries can receive line changes'
      using errcode = '55000';
  end if;

  select a.is_active into v_active
  from public.accounting_accounts a
  where a.business_id = new.business_id and a.id = new.account_id
  for share;
  if v_active is distinct from true then
    raise exception 'Journal lines require an active account'
      using errcode = '22023';
  end if;

  return new;
end;
$accounting$;
revoke all on function private.guard_accounting_journal_line() from public, anon, authenticated;

create trigger accounting_journal_lines_guard
  before insert or update or delete on public.accounting_journal_lines
  for each row execute function private.guard_accounting_journal_line();

create or replace function private.audit_accounting_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $accounting$
declare
  v_row jsonb;
  v_before jsonb;
  v_after jsonb;
  v_business_id uuid;
  v_entry_id uuid;
  v_entity_id uuid;
begin
  if tg_op = 'INSERT' then
    v_row := to_jsonb(new);
    v_after := v_row;
  elsif tg_op = 'UPDATE' then
    v_row := to_jsonb(new);
    v_before := to_jsonb(old);
    v_after := v_row;
  else
    v_row := to_jsonb(old);
    v_before := v_row;
  end if;

  v_business_id := nullif(v_row ->> 'business_id', '')::uuid;
  if tg_table_name = 'accounting_journal_entries' then
    v_entry_id := nullif(v_row ->> 'id', '')::uuid;
    v_entity_id := v_entry_id;
  else
    v_entry_id := nullif(v_row ->> 'journal_entry_id', '')::uuid;
    v_entity_id := nullif(v_row ->> 'id', '')::uuid;
  end if;

  insert into private.accounting_audit_log
    (business_id, journal_entry_id, actor_user_id, entity_type, entity_id, event_type, before_data, after_data)
  values
    (v_business_id, v_entry_id, (select auth.uid()), tg_table_name, v_entity_id, tg_op, v_before, v_after);

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$accounting$;
revoke all on function private.audit_accounting_change() from public, anon, authenticated;

create trigger accounting_accounts_audit
  after insert or update or delete on public.accounting_accounts
  for each row execute function private.audit_accounting_change();

create trigger accounting_journal_entries_audit
  after insert or update or delete on public.accounting_journal_entries
  for each row execute function private.audit_accounting_change();

create trigger accounting_journal_lines_audit
  after insert or update or delete on public.accounting_journal_lines
  for each row execute function private.audit_accounting_change();

alter table public.accounting_accounts enable row level security;
alter table public.accounting_journal_entries enable row level security;
alter table public.accounting_journal_lines enable row level security;

create policy accounting_accounts_read
  on public.accounting_accounts for select to authenticated
  using (
    (select private.has_business_permission(business_id, 'finance.accounts.read', null))
    or (select private.has_business_permission(business_id, 'finance.accounts.manage', null))
    or (select private.has_business_permission(business_id, 'finance.journals.manage', null))
    or (select private.has_business_permission(business_id, 'finance.journals.post', null))
  );
create policy accounting_accounts_insert
  on public.accounting_accounts for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (select private.has_business_permission(business_id, 'finance.accounts.manage', null))
  );
create policy accounting_accounts_update
  on public.accounting_accounts for update to authenticated
  using ((select private.has_business_permission(business_id, 'finance.accounts.manage', null)))
  with check ((select private.has_business_permission(business_id, 'finance.accounts.manage', null)));

create policy accounting_journal_entries_read
  on public.accounting_journal_entries for select to authenticated
  using (
    (select private.has_business_permission(business_id, 'finance.journals.read', null))
    or (select private.has_business_permission(business_id, 'finance.journals.manage', null))
    or (select private.has_business_permission(business_id, 'finance.journals.post', null))
  );
create policy accounting_journal_entries_insert
  on public.accounting_journal_entries for insert to authenticated
  with check (
    status = 'draft'
    and created_by = (select auth.uid())
    and (select private.has_business_permission(business_id, 'finance.journals.manage', null))
  );
create policy accounting_journal_entries_update_draft
  on public.accounting_journal_entries for update to authenticated
  using (
    status = 'draft'
    and (select private.has_business_permission(business_id, 'finance.journals.manage', null))
  )
  with check (
    status = 'draft'
    and (select private.has_business_permission(business_id, 'finance.journals.manage', null))
  );
create policy accounting_journal_entries_post
  on public.accounting_journal_entries for update to authenticated
  using (
    status = 'draft'
    and (select private.has_business_permission(business_id, 'finance.journals.post', null))
  )
  with check (
    status = 'posted'
    and posted_by = (select auth.uid())
    and (select private.has_business_permission(business_id, 'finance.journals.post', null))
  );

create policy accounting_journal_lines_read
  on public.accounting_journal_lines for select to authenticated
  using (
    exists (
      select 1 from public.accounting_journal_entries e
      where e.business_id = accounting_journal_lines.business_id
        and e.id = accounting_journal_lines.journal_entry_id
        and (
          (select private.has_business_permission(e.business_id, 'finance.journals.read', null))
          or (select private.has_business_permission(e.business_id, 'finance.journals.manage', null))
          or (select private.has_business_permission(e.business_id, 'finance.journals.post', null))
        )
    )
  );
create policy accounting_journal_lines_insert
  on public.accounting_journal_lines for insert to authenticated
  with check (
    exists (
      select 1 from public.accounting_journal_entries e
      where e.business_id = accounting_journal_lines.business_id
        and e.id = accounting_journal_lines.journal_entry_id
        and e.status = 'draft'
        and (select private.has_business_permission(e.business_id, 'finance.journals.manage', null))
    )
  );
create policy accounting_journal_lines_update
  on public.accounting_journal_lines for update to authenticated
  using (
    exists (
      select 1 from public.accounting_journal_entries e
      where e.business_id = accounting_journal_lines.business_id
        and e.id = accounting_journal_lines.journal_entry_id
        and e.status = 'draft'
        and (select private.has_business_permission(e.business_id, 'finance.journals.manage', null))
    )
  )
  with check (
    exists (
      select 1 from public.accounting_journal_entries e
      where e.business_id = accounting_journal_lines.business_id
        and e.id = accounting_journal_lines.journal_entry_id
        and e.status = 'draft'
        and (select private.has_business_permission(e.business_id, 'finance.journals.manage', null))
    )
  );
create policy accounting_journal_lines_delete
  on public.accounting_journal_lines for delete to authenticated
  using (
    exists (
      select 1 from public.accounting_journal_entries e
      where e.business_id = accounting_journal_lines.business_id
        and e.id = accounting_journal_lines.journal_entry_id
        and e.status = 'draft'
        and (select private.has_business_permission(e.business_id, 'finance.journals.manage', null))
    )
  );

revoke all on table public.accounting_accounts, public.accounting_journal_entries,
  public.accounting_journal_lines from public, anon, authenticated;
grant select, insert, update on public.accounting_accounts to authenticated;
grant select, insert, update on public.accounting_journal_entries to authenticated;
grant select, insert, update, delete on public.accounting_journal_lines to authenticated;

create or replace function public.create_accounting_journal_draft(
  p_business_id uuid,
  p_entry_number text,
  p_entry_date date,
  p_description text,
  p_lines jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $accounting$
declare
  v_entry_id uuid;
  v_count integer;
begin
  if (select auth.uid()) is null
     or not private.has_business_permission(p_business_id, 'finance.journals.manage', null) then
    raise exception 'Not authorized to create accounting journals' using errcode = '42501';
  end if;

  if p_entry_number is null or char_length(btrim(p_entry_number)) not between 1 and 40
     or p_description is null or char_length(btrim(p_description)) not between 2 and 1000
     or p_lines is null or jsonb_typeof(p_lines) <> 'array' then
    raise exception 'Invalid accounting journal input' using errcode = '22023';
  end if;

  select count(*) into v_count from jsonb_array_elements(p_lines);
  if v_count < 2 or v_count > 100 then
    raise exception 'A journal draft requires between 2 and 100 lines' using errcode = '22023';
  end if;

  -- Reject excess precision and malformed debit/credit pairs before numeric(18,2)
  -- can round values or let a client bypass the web form's validation.
  if exists (
    select 1
    from jsonb_array_elements(p_lines) as item(value)
    where jsonb_typeof(item.value) <> 'object'
       or coalesce(nullif(item.value ->> 'debit', '')::numeric, 0) < 0
       or coalesce(nullif(item.value ->> 'credit', '')::numeric, 0) < 0
       or scale(coalesce(nullif(item.value ->> 'debit', '')::numeric, 0)) > 2
       or scale(coalesce(nullif(item.value ->> 'credit', '')::numeric, 0)) > 2
       or (
         coalesce(nullif(item.value ->> 'debit', '')::numeric, 0) > 0
         and coalesce(nullif(item.value ->> 'credit', '')::numeric, 0) > 0
       )
       or (
         coalesce(nullif(item.value ->> 'debit', '')::numeric, 0) = 0
         and coalesce(nullif(item.value ->> 'credit', '')::numeric, 0) = 0
       )
  ) then
    raise exception 'Journal line amounts must be non-negative, have at most two decimals, and use exactly one side'
      using errcode = '22023';
  end if;

  insert into public.accounting_journal_entries
    (business_id, entry_number, entry_date, description, created_by)
  values
    (p_business_id, btrim(p_entry_number), coalesce(p_entry_date, current_date), btrim(p_description), (select auth.uid()))
  returning id into v_entry_id;

  insert into public.accounting_journal_lines
    (business_id, journal_entry_id, line_number, account_id, description, debit, credit)
  select
    p_business_id,
    v_entry_id,
    x.ordinality::integer,
    (x.item ->> 'account_id')::uuid,
    nullif(btrim(x.item ->> 'description'), ''),
    coalesce(nullif(x.item ->> 'debit', '')::numeric, 0),
    coalesce(nullif(x.item ->> 'credit', '')::numeric, 0)
  from jsonb_array_elements(p_lines) with ordinality as x(item, ordinality);

  return v_entry_id;
end;
$accounting$;
revoke all on function public.create_accounting_journal_draft(uuid, text, date, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.create_accounting_journal_draft(uuid, text, date, text, jsonb)
  to authenticated;

create or replace function public.post_accounting_journal_entry(p_journal_entry_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $accounting$
declare
  v_entry public.accounting_journal_entries%rowtype;
  v_line_count integer;
  v_debit numeric(18,2);
  v_credit numeric(18,2);
begin
  select * into v_entry
  from public.accounting_journal_entries e
  where e.id = p_journal_entry_id
  for update;

  if not found
     or not private.has_business_permission(v_entry.business_id, 'finance.journals.post', null) then
    raise exception 'Not authorized to post accounting journal' using errcode = '42501';
  end if;
  if v_entry.status <> 'draft' then
    raise exception 'Only draft journals can be posted' using errcode = '55000';
  end if;

  select count(*), coalesce(sum(l.debit), 0), coalesce(sum(l.credit), 0)
  into v_line_count, v_debit, v_credit
  from public.accounting_journal_lines l
  where l.business_id = v_entry.business_id
    and l.journal_entry_id = v_entry.id;

  if v_line_count < 2 or v_debit <= 0 or v_debit <> v_credit then
    raise exception 'Journal is not balanced; debit and credit totals must match'
      using errcode = '23514';
  end if;

  -- Hold shared locks on every referenced account until the posting transaction
  -- commits, so an account cannot be deactivated during the final validation.
  perform a.id
  from public.accounting_accounts a
  join public.accounting_journal_lines l
    on l.business_id = a.business_id and l.account_id = a.id
  where l.business_id = v_entry.business_id
    and l.journal_entry_id = v_entry.id
  order by a.id
  for share of a;

  if exists (
    select 1
    from public.accounting_journal_lines l
    join public.accounting_accounts a
      on a.business_id = l.business_id and a.id = l.account_id
    where l.business_id = v_entry.business_id
      and l.journal_entry_id = v_entry.id
      and not a.is_active
  ) then
    raise exception 'Journal contains an inactive account' using errcode = '23514';
  end if;

  update public.accounting_journal_entries
  set status = 'posted'
  where id = v_entry.id and business_id = v_entry.business_id;
end;
$accounting$;
revoke all on function public.post_accounting_journal_entry(uuid)
  from public, anon, authenticated;
grant execute on function public.post_accounting_journal_entry(uuid)
  to authenticated;


-- Read-only trial balance. Only posted journal lines affect financial reports.
create or replace function public.get_accounting_trial_balance(
  p_business_id uuid,
  p_date_from date default null,
  p_date_to date default null
)
returns table (
  account_id uuid,
  account_code text,
  account_name text,
  account_type text,
  normal_balance text,
  debit_total numeric,
  credit_total numeric,
  balance_debit numeric,
  balance_credit numeric
)
language plpgsql
security invoker
set search_path = ''
as $accounting$
begin
  if (select auth.uid()) is null
     or not private.has_business_permission(p_business_id, 'finance.journals.read', null)
        and not private.has_business_permission(p_business_id, 'finance.journals.manage', null)
        and not private.has_business_permission(p_business_id, 'finance.journals.post', null) then
    raise exception 'Not authorized to read accounting reports' using errcode = '42501';
  end if;

  if p_date_from is not null and p_date_to is not null and p_date_from > p_date_to then
    raise exception 'Report start date must not be after end date' using errcode = '22023';
  end if;

  return query
  select
    a.id,
    a.account_code,
    a.name,
    a.account_type,
    a.normal_balance,
    coalesce(t.debit_total, 0)::numeric,
    coalesce(t.credit_total, 0)::numeric,
    greatest(coalesce(t.debit_total, 0) - coalesce(t.credit_total, 0), 0)::numeric,
    greatest(coalesce(t.credit_total, 0) - coalesce(t.debit_total, 0), 0)::numeric
  from public.accounting_accounts a
  left join (
    select
      l.account_id,
      sum(l.debit)::numeric as debit_total,
      sum(l.credit)::numeric as credit_total
    from public.accounting_journal_lines l
    join public.accounting_journal_entries e
      on e.business_id = l.business_id and e.id = l.journal_entry_id
    where l.business_id = p_business_id
      and e.status = 'posted'
      and (p_date_from is null or e.entry_date >= p_date_from)
      and (p_date_to is null or e.entry_date <= p_date_to)
    group by l.account_id
  ) t on t.account_id = a.id
  where a.business_id = p_business_id
  order by a.account_code;
end;
$accounting$;
revoke all on function public.get_accounting_trial_balance(uuid, date, date)
  from public, anon, authenticated;
grant execute on function public.get_accounting_trial_balance(uuid, date, date)
  to authenticated;

commit;
