-- Controlled supersession for new legal versions without hiding the currently
-- published text during drafting and independent review.
begin;

-- A document may have only one unpublished pending/verified version at a time.
create unique index tax_legal_versions_one_unpublished_review_idx
  on public.tax_legal_versions(document_id)
  where review_status in ('pending','verified') and published_at is null;

create or replace function private.guard_tax_legal_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $tax_version_guard_v2$
declare
  v_document_id uuid;
begin
  if tg_op='UPDATE' then
    if old.published_at is not null then
      -- A published version is immutable except for one controlled, one-way
      -- closure of an open validity interval when a later version is published.
      if old.valid_until is null
         and new.valid_until is not null
         and new.valid_until > old.valid_from
         and (to_jsonb(new) - 'valid_until') = (to_jsonb(old) - 'valid_until') then
        return new;
      end if;
      raise exception 'Published legal versions are immutable except for validity closure' using errcode='55000';
    end if;
    if old.review_status='verified' then
      if old.published_at is null and new.published_at is not null
         and (to_jsonb(new) - 'published_at') = (to_jsonb(old) - 'published_at') then
        -- Close any currently published open-ended predecessor only at the
        -- moment the replacement is actually published. Drafts never displace
        -- the currently visible legal text.
        update public.tax_legal_versions previous
        set valid_until=new.valid_from
        where previous.document_id=new.document_id
          and previous.id is distinct from new.id
          and previous.review_status='verified'
          and previous.published_at is not null
          and previous.valid_until is null
          and previous.valid_from < new.valid_from;
        if exists (
          select 1 from public.tax_legal_versions v
          where v.document_id=new.document_id
            and v.id is distinct from new.id
            and daterange(v.valid_from,v.valid_until,'[)') &&
                daterange(new.valid_from,new.valid_until,'[)')
        ) then
          raise exception 'Published legal version periods must not overlap' using errcode='23P01';
        end if;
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
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_document_id::text,0));

  if exists (
    select 1 from public.tax_legal_versions v
    where v.document_id=v_document_id
      and v.id is distinct from new.id
      and daterange(v.valid_from,v.valid_until,'[)') &&
          daterange(new.valid_from,new.valid_until,'[)')
      -- During preparation, allow overlap with the currently published
      -- open-ended predecessor. It remains visible until the replacement
      -- passes review and is published.
      and not (
        new.published_at is null
        and v.review_status='verified'
        and v.published_at is not null
        and v.valid_until is null
        and new.valid_from > v.valid_from
        and new.supersedes_version_id is not distinct from v.id
      )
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
$tax_version_guard_v2$;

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
as $tax_admin_create_version_v2$
declare
  v_id uuid;
  v_latest_published_version_id uuid;
begin
  if not private.is_platform_tax_admin() then
    raise exception 'Platform tax administrator access required' using errcode='42501';
  end if;
  if not exists (
    select 1 from public.tax_legal_documents d
    where d.id=p_document_id and d.lifecycle_status in ('draft','under_review','published')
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
  select v.id into v_latest_published_version_id
  from public.tax_legal_versions v
  where v.document_id=p_document_id and v.published_at is not null
  order by v.valid_from desc,v.version_number desc
  limit 1;
  if v_latest_published_version_id is not null
     and p_supersedes_version_id is distinct from v_latest_published_version_id then
    raise exception 'A replacement version must explicitly supersede the latest published version' using errcode='23514';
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
$tax_admin_create_version_v2$;

create or replace function public.tax_admin_submit_document(p_document_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $tax_admin_submit_document_v2$
declare
  v_status text;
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
  select lifecycle_status into v_status
  from public.tax_legal_documents where id=p_document_id;
  if v_status='draft' then
    update public.tax_legal_documents
    set lifecycle_status='under_review',updated_at=now()
    where id=p_document_id;
  elsif v_status not in ('under_review','published') or v_status is null then
    raise exception 'Document cannot be submitted in its current state' using errcode='55000';
  end if;
end;
$tax_admin_submit_document_v2$;

create or replace function public.tax_admin_review_version(
  p_version_id uuid,
  p_decision text,
  p_notes text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $tax_admin_review_version_v2$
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
    and v.published_at is null and d.lifecycle_status in ('under_review','published');
  if v_document_id is null then
    raise exception 'Version is not awaiting review' using errcode='55000';
  end if;
  select l.actor_user_id into v_creator
  from private.tax_registry_audit_log l
  where l.entity_type='tax_legal_versions'
    and l.entity_id=p_version_id and l.operation='INSERT'
  order by l.created_at asc,l.id asc
  limit 1;
  if v_creator is null or v_creator=(select auth.uid()) then
    raise exception 'A different administrator must review the submitted version' using errcode='42501';
  end if;
  if p_decision='approved' then
    update public.tax_legal_versions
    set review_status='verified',reviewed_by=(select auth.uid()),reviewed_at=now()
    where id=p_version_id;
  elsif p_decision in ('rejected','returned') then
    update public.tax_legal_versions set review_status='rejected'
    where id=p_version_id;
  end if;
  insert into private.tax_content_reviews
    (entity_type,entity_id,reviewer_user_id,decision,notes)
  values
    ('tax_legal_version',p_version_id,(select auth.uid()),p_decision,
     nullif(btrim(coalesce(p_notes,'')),''));
end;
$tax_admin_review_version_v2$;

create or replace function public.tax_admin_publish_version(p_version_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $tax_admin_publish_version_v2$
declare
  v_document_id uuid;
  v_document_status text;
begin
  if not private.is_platform_tax_admin() then
    raise exception 'Platform tax administrator access required' using errcode='42501';
  end if;
  select v.document_id,d.lifecycle_status into v_document_id,v_document_status
  from public.tax_legal_versions v
  join public.tax_legal_documents d on d.id=v.document_id
  where v.id=p_version_id and v.review_status='verified'
    and v.published_at is null and d.lifecycle_status in ('under_review','published')
    and exists (select 1 from public.tax_legal_provisions p where p.version_id=v.id);
  if v_document_id is null then
    raise exception 'Only reviewed versions with legal provisions can be published' using errcode='55000';
  end if;
  update public.tax_legal_versions set published_at=now() where id=p_version_id;
  if v_document_status='under_review' then
    update public.tax_legal_documents
    set lifecycle_status='published',updated_at=now()
    where id=v_document_id and lifecycle_status='under_review';
    if not found then
      raise exception 'Document state changed during publication' using errcode='40001';
    end if;
  else
    update public.tax_legal_documents
    set updated_at=now()
    where id=v_document_id and lifecycle_status='published';
  end if;
end;
$tax_admin_publish_version_v2$;

commit;
