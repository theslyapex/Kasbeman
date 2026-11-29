-- Controlled central-admin workflow for the versioned Iranian tax-law registry.
-- Platform-admin authority comes only from server-managed Auth app_metadata.
-- No direct authenticated INSERT/UPDATE grants are added to registry tables.
begin;

create or replace function private.is_platform_tax_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $tax_platform_admin$
  select coalesce(
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb
      -> 'app_metadata' ->> 'platform_tax_admin') = 'true',
    false
  );
$tax_platform_admin$;

revoke all on function private.is_platform_tax_admin() from public, anon;
grant execute on function private.is_platform_tax_admin() to authenticated;

create policy tax_legal_sources_platform_admin_read
  on public.tax_legal_sources for select to authenticated
  using (private.is_platform_tax_admin());
create policy tax_legal_documents_platform_admin_read
  on public.tax_legal_documents for select to authenticated
  using (private.is_platform_tax_admin());
create policy tax_legal_versions_platform_admin_read
  on public.tax_legal_versions for select to authenticated
  using (private.is_platform_tax_admin());
create policy tax_legal_provisions_platform_admin_read
  on public.tax_legal_provisions for select to authenticated
  using (private.is_platform_tax_admin());
create policy tax_legal_amendments_platform_admin_read
  on public.tax_legal_amendments for select to authenticated
  using (private.is_platform_tax_admin());
create policy tax_rule_sets_platform_admin_read
  on public.tax_rule_sets for select to authenticated
  using (private.is_platform_tax_admin());

create or replace function public.tax_admin_is_enabled()
returns boolean
language sql
stable
security definer
set search_path = ''
as $tax_admin_is_enabled$
  select private.is_platform_tax_admin();
$tax_admin_is_enabled$;
revoke all on function public.tax_admin_is_enabled() from public, anon;
grant execute on function public.tax_admin_is_enabled() to authenticated;

create or replace function public.tax_admin_create_source(
  p_title text,
  p_authority text,
  p_source_type text,
  p_canonical_url text,
  p_is_primary_source boolean default true,
  p_trust_level text default 'official'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $tax_admin_create_source$
declare
  v_id uuid;
begin
  if not private.is_platform_tax_admin() then
    raise exception 'Platform tax administrator access required' using errcode='42501';
  end if;
  if p_is_primary_source and p_trust_level <> 'official' then
    raise exception 'Primary legal sources must have official trust level' using errcode='23514';
  end if;
  insert into public.tax_legal_sources
    (title,authority,source_type,canonical_url,is_primary_source,trust_level)
  values
    (btrim(p_title),btrim(p_authority),p_source_type,btrim(p_canonical_url),p_is_primary_source,p_trust_level)
  returning id into v_id;
  return v_id;
end;
$tax_admin_create_source$;

create or replace function public.tax_admin_create_document(
  p_document_type text,
  p_title text,
  p_issuing_authority text,
  p_document_number text,
  p_canonical_identifier text,
  p_adopted_at date,
  p_published_at date,
  p_source_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $tax_admin_create_document$
declare
  v_id uuid;
begin
  if not private.is_platform_tax_admin() then
    raise exception 'Platform tax administrator access required' using errcode='42501';
  end if;
  if not exists (
    select 1 from public.tax_legal_sources s
    where s.id=p_source_id and s.is_active
      and s.is_primary_source and s.trust_level='official'
  ) then
    raise exception 'Document must cite an active official primary source' using errcode='23514';
  end if;
  insert into public.tax_legal_documents
    (document_type,title,issuing_authority,document_number,canonical_identifier,
     adopted_at,published_at,source_id,lifecycle_status)
  values
    (p_document_type,btrim(p_title),btrim(p_issuing_authority),
     nullif(btrim(coalesce(p_document_number,'')),''),btrim(p_canonical_identifier),
     p_adopted_at,p_published_at,p_source_id,'draft')
  returning id into v_id;
  return v_id;
end;
$tax_admin_create_document$;

create or replace function public.tax_admin_create_version(
  p_document_id uuid,
  p_version_number integer,
  p_valid_from date,
  p_valid_until date,
  p_source_id uuid,
  p_source_url text,
  p_source_checksum text,
  p_supersedes_version_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $tax_admin_create_version$
declare
  v_id uuid;
begin
  if not private.is_platform_tax_admin() then
    raise exception 'Platform tax administrator access required' using errcode='42501';
  end if;
  if not exists (
    select 1 from public.tax_legal_documents d
    where d.id=p_document_id and d.lifecycle_status in ('draft','under_review')
  ) then
    raise exception 'Document is not open for version preparation' using errcode='55000';
  end if;
  if not exists (
    select 1 from public.tax_legal_sources s
    where s.id=p_source_id and s.is_active
      and s.is_primary_source and s.trust_level='official'
  ) then
    raise exception 'Version must cite an active official primary source' using errcode='23514';
  end if;
  insert into public.tax_legal_versions
    (document_id,version_number,valid_from,valid_until,source_id,source_url,
     source_checksum,supersedes_version_id)
  values
    (p_document_id,p_version_number,p_valid_from,p_valid_until,p_source_id,
     btrim(p_source_url),lower(p_source_checksum),p_supersedes_version_id)
  returning id into v_id;
  return v_id;
end;
$tax_admin_create_version$;

create or replace function public.tax_admin_add_provision(
  p_version_id uuid,
  p_parent_provision_id uuid,
  p_provision_kind text,
  p_provision_number text,
  p_heading text,
  p_official_text text,
  p_normalized_text text,
  p_display_order integer default 0
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $tax_admin_add_provision$
declare
  v_id uuid;
begin
  if not private.is_platform_tax_admin() then
    raise exception 'Platform tax administrator access required' using errcode='42501';
  end if;
  insert into public.tax_legal_provisions
    (version_id,parent_provision_id,provision_kind,provision_number,heading,
     official_text,normalized_text,display_order)
  values
    (p_version_id,p_parent_provision_id,p_provision_kind,btrim(p_provision_number),
     nullif(btrim(coalesce(p_heading,'')),''),p_official_text,
     nullif(btrim(coalesce(p_normalized_text,'')),''),p_display_order)
  returning id into v_id;
  return v_id;
end;
$tax_admin_add_provision$;

create or replace function public.tax_admin_submit_document(p_document_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $tax_admin_submit_document$
begin
  if not private.is_platform_tax_admin() then
    raise exception 'Platform tax administrator access required' using errcode='42501';
  end if;
  if not exists (
    select 1 from public.tax_legal_versions v
    where v.document_id=p_document_id and v.review_status='pending'
      and v.published_at is null
  ) then
    raise exception 'Document must contain a draft version before review' using errcode='55000';
  end if;
  update public.tax_legal_documents
  set lifecycle_status='under_review',updated_at=now()
  where id=p_document_id and lifecycle_status='draft';
  if not found and not exists (
    select 1 from public.tax_legal_documents
    where id=p_document_id and lifecycle_status='under_review'
  ) then
    raise exception 'Document cannot be submitted in its current state' using errcode='55000';
  end if;
end;
$tax_admin_submit_document$;

create or replace function public.tax_admin_review_version(
  p_version_id uuid,
  p_decision text,
  p_notes text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $tax_admin_review_version$
declare
  v_creator uuid;
  v_document_id uuid;
begin
  if not private.is_platform_tax_admin() then
    raise exception 'Platform tax administrator access required' using errcode='42501';
  end if;
  if p_decision is null or p_decision not in ('approved','rejected','returned') then
    raise exception 'Unsupported review decision' using errcode='22023';
  end if;
  select v.document_id into v_document_id
  from public.tax_legal_versions v
  join public.tax_legal_documents d on d.id=v.document_id
  where v.id=p_version_id and v.review_status='pending'
    and v.published_at is null and d.lifecycle_status='under_review';
  if v_document_id is null then
    raise exception 'Version is not awaiting review' using errcode='55000';
  end if;
  select l.actor_user_id into v_creator
  from private.tax_registry_audit_log l
  where l.entity_type='tax_legal_versions'
    and l.entity_id=p_version_id and l.operation='INSERT'
  order by l.created_at asc, l.id asc
  limit 1;
  if v_creator is null or v_creator=(select auth.uid()) then
    raise exception 'A different administrator must review the submitted version' using errcode='42501';
  end if;
  if p_decision='approved' then
    update public.tax_legal_versions
    set review_status='verified',reviewed_by=(select auth.uid()),reviewed_at=now()
    where id=p_version_id;
  elsif p_decision in ('rejected','returned') then
    -- Provisions are immutable. A returned/rejected submission must be
    -- corrected in a new version rather than silently editing legal text.
    update public.tax_legal_versions
    set review_status='rejected'
    where id=p_version_id;
  end if;
  insert into private.tax_content_reviews
    (entity_type,entity_id,reviewer_user_id,decision,notes)
  values
    ('tax_legal_version',p_version_id,(select auth.uid()),p_decision,
     nullif(btrim(coalesce(p_notes,'')),'')); 
end;
$tax_admin_review_version$;

create or replace function public.tax_admin_publish_version(p_version_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $tax_admin_publish_version$
declare
  v_document_id uuid;
begin
  if not private.is_platform_tax_admin() then
    raise exception 'Platform tax administrator access required' using errcode='42501';
  end if;
  select v.document_id into v_document_id
  from public.tax_legal_versions v
  join public.tax_legal_documents d on d.id=v.document_id
  where v.id=p_version_id and v.review_status='verified'
    and v.published_at is null and d.lifecycle_status='under_review'
    and exists (select 1 from public.tax_legal_provisions p where p.version_id=v.id);
  if v_document_id is null then
    raise exception 'Only reviewed versions with legal provisions can be published' using errcode='55000';
  end if;
  update public.tax_legal_versions set published_at=now() where id=p_version_id;
  update public.tax_legal_documents
  set lifecycle_status='published',updated_at=now()
  where id=v_document_id and lifecycle_status='under_review';
  if not found then
    raise exception 'Document state changed during publication' using errcode='40001';
  end if;
end;
$tax_admin_publish_version$;

revoke all on function public.tax_admin_create_source(text,text,text,text,boolean,text) from public, anon;
revoke all on function public.tax_admin_create_document(text,text,text,text,text,date,date,uuid) from public, anon;
revoke all on function public.tax_admin_create_version(uuid,integer,date,date,uuid,text,text,uuid) from public, anon;
revoke all on function public.tax_admin_add_provision(uuid,uuid,text,text,text,text,text,integer) from public, anon;
revoke all on function public.tax_admin_submit_document(uuid) from public, anon;
revoke all on function public.tax_admin_review_version(uuid,text,text) from public, anon;
revoke all on function public.tax_admin_publish_version(uuid) from public, anon;

grant execute on function public.tax_admin_create_source(text,text,text,text,boolean,text) to authenticated;
grant execute on function public.tax_admin_create_document(text,text,text,text,text,date,date,uuid) to authenticated;
grant execute on function public.tax_admin_create_version(uuid,integer,date,date,uuid,text,text,uuid) to authenticated;
grant execute on function public.tax_admin_add_provision(uuid,uuid,text,text,text,text,text,integer) to authenticated;
grant execute on function public.tax_admin_submit_document(uuid) to authenticated;
grant execute on function public.tax_admin_review_version(uuid,text,text) to authenticated;
grant execute on function public.tax_admin_publish_version(uuid) to authenticated;

commit;
