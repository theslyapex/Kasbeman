-- Versioned legal registry for Iranian tax legislation and compliance rules.
-- Local-first migration: do not apply to production without explicit approval.
begin;

insert into public.permissions
  (permission_key, module_key, action_key, label_fa, description_fa, is_sensitive)
values
  ('tax.laws.read', 'tax', 'laws_read', 'مطالعه قوانین مالیاتی', 'مشاهده قوانین و مقررات مالیاتی منتشرشده', false),
  ('tax.compliance.read', 'tax', 'compliance_read', 'مشاهده وضعیت انطباق مالیاتی', 'مشاهده هشدارها و وضعیت کنترل‌های مالیاتی کسب‌وکار', true),
  ('tax.compliance.manage', 'tax', 'compliance_manage', 'مدیریت تنظیمات مالیاتی', 'مدیریت تنظیمات و اطلاعات مالیاتی کسب‌وکار', true)
on conflict (permission_key) do nothing;

insert into public.role_permissions (business_id, role_id, permission_key)
select r.business_id, r.id, p.permission_key
from public.roles r
join public.permissions p on p.permission_key in ('tax.laws.read','tax.compliance.read','tax.compliance.manage')
where r.is_system and r.role_key in ('owner','admin')
on conflict do nothing;

create table public.tax_legal_sources (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  authority text not null,
  source_type text not null,
  canonical_url text not null,
  is_primary_source boolean not null default false,
  trust_level text not null default 'official',
  is_active boolean not null default true,
  last_checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tax_legal_sources_type_check
    check (source_type in ('official_gazette','government_portal','tax_authority','official_document','secondary_reference')),
  constraint tax_legal_sources_trust_check
    check (trust_level in ('official','verified_secondary','discovery_only')),
  constraint tax_legal_sources_title_check check (char_length(btrim(title)) between 3 and 200),
  constraint tax_legal_sources_authority_check check (char_length(btrim(authority)) between 2 and 200),
  constraint tax_legal_sources_url_check check (canonical_url ~ '^https://')
);
create unique index tax_legal_sources_url_unique on public.tax_legal_sources(canonical_url);

create table public.tax_legal_documents (
  id uuid primary key default gen_random_uuid(),
  document_type text not null,
  title text not null,
  issuing_authority text not null,
  document_number text,
  canonical_identifier text not null unique,
  adopted_at date,
  published_at date,
  source_id uuid not null references public.tax_legal_sources(id) on delete restrict,
  lifecycle_status text not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tax_legal_documents_type_check
    check (document_type in ('direct_tax_law','vat_law','taxpayer_system_law','annual_budget','bylaw','circular','directive','resolution','ruling','other')),
  constraint tax_legal_documents_status_check
    check (lifecycle_status in ('draft','under_review','published','repealed','archived')),
  constraint tax_legal_documents_title_check check (char_length(btrim(title)) between 3 and 300),
  constraint tax_legal_documents_identifier_check check (char_length(btrim(canonical_identifier)) between 3 and 160)
);
create index tax_legal_documents_type_status_idx
  on public.tax_legal_documents(document_type,lifecycle_status,published_at desc);

create table public.tax_legal_versions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.tax_legal_documents(id) on delete restrict,
  version_number integer not null,
  valid_from date not null,
  valid_until date,
  source_id uuid not null references public.tax_legal_sources(id) on delete restrict,
  source_url text not null,
  source_checksum text not null,
  extracted_text_checksum text,
  review_status text not null default 'pending',
  reviewed_by uuid references auth.users(id) on delete restrict,
  reviewed_at timestamptz,
  published_at timestamptz,
  supersedes_version_id uuid references public.tax_legal_versions(id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint tax_legal_versions_number_unique unique(document_id,version_number),
  constraint tax_legal_versions_document_id_id_unique unique(document_id,id),
  constraint tax_legal_versions_validity_check check (valid_until is null or valid_until > valid_from),
  constraint tax_legal_versions_review_check check (review_status in ('pending','verified','rejected')),
  constraint tax_legal_versions_checksum_check check (source_checksum ~ '^[0-9a-f]{64}$'),
  constraint tax_legal_versions_extracted_checksum_check
    check (extracted_text_checksum is null or extracted_text_checksum ~ '^[0-9a-f]{64}$'),
  constraint tax_legal_versions_review_shape check (
    (review_status = 'verified' and reviewed_by is not null and reviewed_at is not null)
    or (review_status <> 'verified' and reviewed_by is null and reviewed_at is null)
  ),
  constraint tax_legal_versions_publish_shape check (
    published_at is null or (review_status = 'verified' and published_at >= reviewed_at)
  ),
  constraint tax_legal_versions_source_url_check check (source_url ~ '^https://')
);
create index tax_legal_versions_current_idx
  on public.tax_legal_versions(document_id,valid_from desc);
create index tax_legal_versions_published_idx
  on public.tax_legal_versions(valid_from,valid_until)
  where review_status='verified' and published_at is not null;

create table public.tax_legal_provisions (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.tax_legal_versions(id) on delete restrict,
  parent_provision_id uuid references public.tax_legal_provisions(id) on delete restrict,
  provision_kind text not null,
  provision_number text not null,
  heading text,
  official_text text not null,
  normalized_text text,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint tax_legal_provisions_kind_check
    check (provision_kind in ('chapter','section','article','paragraph','note','clause','annex')),
  constraint tax_legal_provisions_number_check check (char_length(btrim(provision_number)) between 1 and 80),
  constraint tax_legal_provisions_text_check check (char_length(btrim(official_text)) between 1 and 100000),
  constraint tax_legal_provisions_heading_check check (heading is null or char_length(heading) <= 500),
  constraint tax_legal_provisions_order_check check (display_order >= 0),
  constraint tax_legal_provisions_id_version_unique unique(version_id,id)
);
create index tax_legal_provisions_version_order_idx
  on public.tax_legal_provisions(version_id,display_order,provision_number);
create index tax_legal_provisions_search_idx
  on public.tax_legal_provisions using gin (
    to_tsvector('simple', coalesce(heading,'') || ' ' || coalesce(normalized_text,official_text))
  );

create table public.tax_legal_amendments (
  id uuid primary key default gen_random_uuid(),
  source_document_id uuid not null references public.tax_legal_documents(id) on delete restrict,
  target_document_id uuid not null references public.tax_legal_documents(id) on delete restrict,
  target_provision_id uuid references public.tax_legal_provisions(id) on delete restrict,
  change_kind text not null,
  change_summary text not null,
  effective_from date not null,
  effective_until date,
  review_status text not null default 'pending',
  created_at timestamptz not null default now(),
  constraint tax_legal_amendments_change_check
    check (change_kind in ('insert','replace','repeal','interpretation','rate_change','other')),
  constraint tax_legal_amendments_review_check check (review_status in ('pending','verified','rejected')),
  constraint tax_legal_amendments_validity_check check (effective_until is null or effective_until > effective_from),
  constraint tax_legal_amendments_summary_check check (char_length(btrim(change_summary)) between 5 and 3000)
);
create index tax_legal_amendments_target_date_idx
  on public.tax_legal_amendments(target_document_id,effective_from desc);

create table public.tax_rule_sets (
  id uuid primary key default gen_random_uuid(),
  rule_key text not null unique,
  title text not null,
  description text,
  tax_type text not null,
  jurisdiction text not null default 'IR',
  effective_from date not null,
  effective_until date,
  rule_payload jsonb not null,
  source_provision_ids uuid[] not null,
  engine_version text not null,
  review_status text not null default 'pending',
  reviewed_by uuid references auth.users(id) on delete restrict,
  reviewed_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  constraint tax_rule_sets_type_check check (tax_type in ('direct_tax','vat','taxpayer_system','withholding','payroll','other')),
  constraint tax_rule_sets_validity_check check (effective_until is null or effective_until > effective_from),
  constraint tax_rule_sets_payload_check check (jsonb_typeof(rule_payload)='object' and rule_payload <> '{}'::jsonb),
  constraint tax_rule_sets_sources_check check (cardinality(source_provision_ids) > 0),
  constraint tax_rule_sets_review_check check (review_status in ('pending','verified','rejected')),
  constraint tax_rule_sets_review_shape check (
    (review_status='verified' and reviewed_by is not null and reviewed_at is not null)
    or (review_status<>'verified' and reviewed_by is null and reviewed_at is null)
  ),
  constraint tax_rule_sets_publish_shape check (
    published_at is null or (review_status='verified' and published_at >= reviewed_at)
  )
);
create index tax_rule_sets_active_idx
  on public.tax_rule_sets(tax_type,effective_from,effective_until)
  where review_status='verified' and published_at is not null;

create table private.tax_content_reviews (
  id bigint generated always as identity primary key,
  entity_type text not null,
  entity_id uuid not null,
  reviewer_user_id uuid references auth.users(id) on delete restrict,
  decision text not null,
  notes text,
  created_at timestamptz not null default now(),
  constraint tax_content_reviews_decision_check check (decision in ('approved','rejected','returned'))
);
revoke all on table private.tax_content_reviews from public,anon,authenticated;
alter table private.tax_content_reviews enable row level security;

create table private.tax_registry_audit_log (
  id bigint generated always as identity primary key,
  entity_type text not null,
  entity_id uuid not null,
  actor_user_id uuid,
  operation text not null,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now()
);
create index tax_registry_audit_created_idx on private.tax_registry_audit_log(created_at desc);
revoke all on table private.tax_registry_audit_log from public,anon,authenticated;
alter table private.tax_registry_audit_log enable row level security;

create or replace function private.audit_tax_registry_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $tax_audit$
declare
  v_old jsonb;
  v_new jsonb;
  v_id uuid;
begin
  if tg_op <> 'INSERT' then v_old := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then v_new := to_jsonb(new); end if;
  v_id := coalesce((v_new ->> 'id')::uuid,(v_old ->> 'id')::uuid);
  insert into private.tax_registry_audit_log
    (entity_type,entity_id,actor_user_id,operation,before_data,after_data)
  values (tg_table_name,v_id,(select auth.uid()),tg_op,v_old,v_new);
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$tax_audit$;
revoke all on function private.audit_tax_registry_change() from public,anon,authenticated;

create or replace function private.guard_tax_legal_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $tax_version_guard$
declare
  v_document_id uuid;
begin
  if tg_op='UPDATE' then
    if old.published_at is not null then
      raise exception 'Published legal versions are immutable' using errcode='55000';
    end if;
    if old.review_status='verified' then
      if old.published_at is null and new.published_at is not null
         and (to_jsonb(new) - 'published_at') = (to_jsonb(old) - 'published_at') then
        return new;
      end if;
      raise exception 'Verified legal versions may only transition to published' using errcode='55000';
    end if;
    if new.document_id is distinct from old.document_id
       or new.version_number is distinct from old.version_number then
      raise exception 'Legal version identity cannot be changed' using errcode='23514';
    end if;
  elsif tg_op='DELETE' then
    if old.review_status='verified' or old.published_at is not null then
      raise exception 'Verified or published legal versions cannot be deleted' using errcode='55000';
    end if;
    return old;
  end if;

  v_document_id := new.document_id;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_document_id::text, 0));
  if exists (
    select 1 from public.tax_legal_versions v
    where v.document_id=v_document_id
      and v.id is distinct from new.id
      and daterange(v.valid_from, v.valid_until, '[)') &&
          daterange(new.valid_from, new.valid_until, '[)')
  ) then
    raise exception 'Legal version validity periods must not overlap' using errcode='23P01';
  end if;
  if new.supersedes_version_id is not null and not exists (
    select 1 from public.tax_legal_versions previous
    where previous.id=new.supersedes_version_id
      and previous.document_id=new.document_id
      and previous.valid_from < new.valid_from
  ) then
    raise exception 'Superseded version must belong to the same document and start earlier' using errcode='23514';
  end if;
  return new;
end;
$tax_version_guard$;
revoke all on function private.guard_tax_legal_version() from public,anon,authenticated;

create trigger tax_legal_versions_guard
  before insert or update or delete on public.tax_legal_versions
  for each row execute function private.guard_tax_legal_version();

create or replace function private.guard_tax_provision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $tax_provision_guard$
declare
  v_version_id uuid;
begin
  if tg_op='UPDATE' then
    raise exception 'Legal provision rows are immutable; create a new legal version' using errcode='55000';
  elsif tg_op='DELETE' then
    raise exception 'Legal provision rows cannot be deleted; archive the document version' using errcode='55000';
  end if;
  v_version_id := new.version_id;
  if not exists (
    select 1 from public.tax_legal_versions v
    where v.id=v_version_id and v.review_status='pending' and v.published_at is null
  ) then
    raise exception 'Provisions can only be added to an unverified draft version' using errcode='55000';
  end if;
  if new.parent_provision_id is not null and not exists (
    select 1 from public.tax_legal_provisions p
    where p.id=new.parent_provision_id and p.version_id=v_version_id
  ) then
    raise exception 'Parent provision must belong to the same legal version' using errcode='23514';
  end if;
  return new;
end;
$tax_provision_guard$;
revoke all on function private.guard_tax_provision() from public,anon,authenticated;
create trigger tax_legal_provisions_guard
  before insert or update or delete on public.tax_legal_provisions
  for each row execute function private.guard_tax_provision();

create or replace function private.guard_tax_rule_set()
returns trigger
language plpgsql
security definer
set search_path = ''
as $tax_rule_guard$
begin
  if tg_op='UPDATE' and old.published_at is not null then
    raise exception 'Published tax rules are immutable; create a new rule version' using errcode='55000';
  elsif tg_op='UPDATE' and old.review_status='verified' then
    if old.published_at is null and new.published_at is not null
       and (to_jsonb(new) - 'published_at') = (to_jsonb(old) - 'published_at') then
      return new;
    end if;
    raise exception 'Verified tax rules may only transition to published' using errcode='55000';
  elsif tg_op='DELETE' and (old.review_status='verified' or old.published_at is not null) then
    raise exception 'Verified or published tax rules cannot be deleted' using errcode='55000';
  end if;
  if tg_op<>'DELETE' and exists (
    select 1 from unnest(new.source_provision_ids) as source_id
    where not exists (
      select 1 from public.tax_legal_provisions p
      join public.tax_legal_versions v on v.id=p.version_id
      where p.id=source_id and v.review_status='verified' and v.published_at is not null
    )
  ) then
    raise exception 'Every tax rule source must reference a verified and published legal provision' using errcode='23514';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$tax_rule_guard$;
revoke all on function private.guard_tax_rule_set() from public,anon,authenticated;
create trigger tax_rule_sets_guard
  before insert or update or delete on public.tax_rule_sets
  for each row execute function private.guard_tax_rule_set();

create trigger tax_legal_sources_audit after insert or update or delete on public.tax_legal_sources
  for each row execute function private.audit_tax_registry_change();
create trigger tax_legal_documents_audit after insert or update or delete on public.tax_legal_documents
  for each row execute function private.audit_tax_registry_change();
create trigger tax_legal_versions_audit after insert or update or delete on public.tax_legal_versions
  for each row execute function private.audit_tax_registry_change();
create trigger tax_legal_provisions_audit after insert or update or delete on public.tax_legal_provisions
  for each row execute function private.audit_tax_registry_change();
create trigger tax_legal_amendments_audit after insert or update or delete on public.tax_legal_amendments
  for each row execute function private.audit_tax_registry_change();
create trigger tax_rule_sets_audit after insert or update or delete on public.tax_rule_sets
  for each row execute function private.audit_tax_registry_change();

alter table public.tax_legal_sources enable row level security;
alter table public.tax_legal_documents enable row level security;
alter table public.tax_legal_versions enable row level security;
alter table public.tax_legal_provisions enable row level security;
alter table public.tax_legal_amendments enable row level security;
alter table public.tax_rule_sets enable row level security;

-- SECURITY DEFINER predicates avoid recursive RLS evaluation when policies
-- need to validate publication state across the document/version relationship.
create or replace function private.tax_document_is_public(p_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $tax_doc_public$
  select exists (
    select 1
    from public.tax_legal_documents d
    join public.tax_legal_versions v on v.document_id=d.id
    where d.id=p_document_id
      and d.lifecycle_status in ('published','repealed','archived')
      and v.review_status='verified' and v.published_at is not null
  );
$tax_doc_public$;

create or replace function private.tax_version_is_public(p_version_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $tax_version_public$
  select exists (
    select 1
    from public.tax_legal_versions v
    join public.tax_legal_documents d on d.id=v.document_id
    where v.id=p_version_id
      and v.review_status='verified' and v.published_at is not null
      and d.lifecycle_status in ('published','repealed','archived')
  );
$tax_version_public$;

create or replace function private.tax_source_is_public(p_source_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $tax_source_public$
  select exists (
    select 1
    from public.tax_legal_documents d
    join public.tax_legal_versions v on v.document_id=d.id
    where d.source_id=p_source_id
      and d.lifecycle_status in ('published','repealed','archived')
      and v.review_status='verified' and v.published_at is not null
  ) or exists (
    select 1
    from public.tax_legal_versions v
    join public.tax_legal_documents d on d.id=v.document_id
    where v.source_id=p_source_id
      and d.lifecycle_status in ('published','repealed','archived')
      and v.review_status='verified' and v.published_at is not null
  );
$tax_source_public$;

revoke all on function private.tax_document_is_public(uuid) from public,anon,authenticated;
revoke all on function private.tax_version_is_public(uuid) from public,anon,authenticated;
revoke all on function private.tax_source_is_public(uuid) from public,anon,authenticated;
grant execute on function private.tax_document_is_public(uuid) to authenticated;
grant execute on function private.tax_version_is_public(uuid) to authenticated;
grant execute on function private.tax_source_is_public(uuid) to authenticated;

create policy tax_legal_sources_read_published on public.tax_legal_sources
  for select to authenticated using (private.tax_source_is_public(id));
create policy tax_legal_documents_read_published on public.tax_legal_documents
  for select to authenticated using (private.tax_document_is_public(id));
create policy tax_legal_versions_read_published on public.tax_legal_versions
  for select to authenticated using (private.tax_version_is_public(id));
create policy tax_legal_provisions_read_published on public.tax_legal_provisions
  for select to authenticated using (private.tax_version_is_public(version_id));
create policy tax_legal_amendments_read_verified on public.tax_legal_amendments
  for select to authenticated using (
    review_status='verified'
    and private.tax_document_is_public(source_document_id)
    and private.tax_document_is_public(target_document_id)
  );
create policy tax_rule_sets_read_published on public.tax_rule_sets
  for select to authenticated using (
    review_status='verified' and published_at is not null
  );

revoke all on table public.tax_legal_sources, public.tax_legal_documents,
  public.tax_legal_versions, public.tax_legal_provisions, public.tax_legal_amendments,
  public.tax_rule_sets from public,anon,authenticated;
grant select on public.tax_legal_sources, public.tax_legal_documents,
  public.tax_legal_versions, public.tax_legal_provisions, public.tax_legal_amendments,
  public.tax_rule_sets to authenticated;

commit;
