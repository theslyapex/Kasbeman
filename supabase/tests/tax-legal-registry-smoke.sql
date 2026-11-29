\set ON_ERROR_STOP on

-- Fixture records are intentionally synthetic and are not statements of Iranian law.
INSERT INTO public.tax_legal_sources
  (id,title,authority,source_type,canonical_url,is_primary_source,trust_level)
VALUES
  ('71000000-0000-4000-8000-000000000001','منبع آزمایشی CI','مرجع آزمایشی','official_document','https://example.gov.test/tax-ci',true,'official');

INSERT INTO public.tax_legal_documents
  (id,document_type,title,issuing_authority,canonical_identifier,source_id,lifecycle_status)
VALUES
  ('72000000-0000-4000-8000-000000000001','other','سند آزمایشی منتشرشده','مرجع آزمایشی','CI-TAX-PUBLISHED','71000000-0000-4000-8000-000000000001','published'),
  ('72000000-0000-4000-8000-000000000002','other','سند آزمایشی پیش‌نویس','مرجع آزمایشی','CI-TAX-DRAFT','71000000-0000-4000-8000-000000000001','draft');

INSERT INTO public.tax_legal_versions
  (id,document_id,version_number,valid_from,source_id,source_url,source_checksum)
VALUES
  ('73000000-0000-4000-8000-000000000001','72000000-0000-4000-8000-000000000001',1,
   '2026-01-01','71000000-0000-4000-8000-000000000001','https://example.gov.test/tax-ci/v1',
   repeat('a',64));

INSERT INTO public.tax_legal_versions
  (id,document_id,version_number,valid_from,source_id,source_url,source_checksum)
VALUES
  ('73000000-0000-4000-8000-000000000002','72000000-0000-4000-8000-000000000002',1,
   '2026-01-01','71000000-0000-4000-8000-000000000001','https://example.gov.test/tax-ci/draft',
   repeat('b',64));

INSERT INTO public.tax_legal_provisions
  (id,version_id,provision_kind,provision_number,official_text,normalized_text)
VALUES
  ('74000000-0000-4000-8000-000000000001','73000000-0000-4000-8000-000000000001',
   'article','CI-1','متن مصنوعی ماده آزمایشی برای بررسی نسخه‌بندی.','ماده آزمایشی نسخه‌بندی');

-- Provisions are loaded into a draft first; only then is the complete version
-- reviewed and published, matching the real editorial workflow.
UPDATE public.tax_legal_versions
SET review_status='verified',
    reviewed_by='10000000-0000-4000-8000-000000000001',
    reviewed_at=now(),
    published_at=now()
WHERE id='73000000-0000-4000-8000-000000000001';

DO $tax_registry_test$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.tax_legal_documents'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.tax_legal_versions'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.tax_legal_provisions'::regclass) THEN
    RAISE EXCEPTION 'Tax registry RLS is disabled';
  END IF;

  IF has_table_privilege('anon','public.tax_legal_documents','SELECT')
     OR has_table_privilege('anon','public.tax_legal_versions','SELECT')
     OR has_table_privilege('authenticated','public.tax_legal_documents','INSERT')
     OR has_table_privilege('authenticated','public.tax_legal_versions','UPDATE') THEN
    RAISE EXCEPTION 'Tax registry table grants are too permissive';
  END IF;

  IF (SELECT count(*) FROM public.tax_legal_versions
      WHERE document_id='72000000-0000-4000-8000-000000000001') <> 1 THEN
    RAISE EXCEPTION 'Published fixture version missing for privileged test role';
  END IF;

  BEGIN
    INSERT INTO public.tax_legal_versions
      (document_id,version_number,valid_from,valid_until,source_id,source_url,source_checksum)
    VALUES
      ('72000000-0000-4000-8000-000000000001',2,'2026-06-01',null,
       '71000000-0000-4000-8000-000000000001','https://example.gov.test/tax-ci/overlap',repeat('c',64));
    RAISE EXCEPTION 'Overlapping legal version period was accepted';
  EXCEPTION WHEN exclusion_violation THEN
    NULL;
  END;

  BEGIN
    UPDATE public.tax_legal_versions SET source_url='https://example.gov.test/tampered'
    WHERE id='73000000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'Verified legal version was mutable';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN
    NULL;
  END;

  BEGIN
    UPDATE public.tax_legal_provisions SET official_text='دستکاری'
    WHERE id='74000000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'Legal provision was mutable';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN
    NULL;
  END;
END
$tax_registry_test$;

SET ROLE authenticated;
SET request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';

DO $tax_registry_rls_test$
BEGIN
  IF (SELECT count(*) FROM public.tax_legal_documents
      WHERE canonical_identifier='CI-TAX-PUBLISHED') <> 1 THEN
    RAISE EXCEPTION 'Authenticated users cannot read published legal documents';
  END IF;
  IF (SELECT count(*) FROM public.tax_legal_documents
      WHERE canonical_identifier='CI-TAX-DRAFT') <> 0 THEN
    RAISE EXCEPTION 'Unpublished legal documents leaked through RLS';
  END IF;
  IF (SELECT count(*) FROM public.tax_legal_provisions
      WHERE id='74000000-0000-4000-8000-000000000001') <> 1 THEN
    RAISE EXCEPTION 'Published legal provisions are not readable';
  END IF;
  BEGIN
    INSERT INTO public.tax_legal_sources
      (title,authority,source_type,canonical_url)
    VALUES ('دسترسی غیرمجاز','آزمایش','official_document','https://example.gov.test/unauthorized');
    RAISE EXCEPTION 'Authenticated user unexpectedly inserted a legal source';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END
$tax_registry_rls_test$;

RESET ROLE;

DO $tax_registry_audit_test$
BEGIN
  IF (SELECT count(*) FROM private.tax_registry_audit_log
      WHERE entity_id IN (
        '71000000-0000-4000-8000-000000000001',
        '72000000-0000-4000-8000-000000000001',
        '73000000-0000-4000-8000-000000000001',
        '74000000-0000-4000-8000-000000000001'
      )) < 4 THEN
    RAISE EXCEPTION 'Tax registry audit records were not created';
  END IF;
END
$tax_registry_audit_test$;

