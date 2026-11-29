\set ON_ERROR_STOP on

-- A replacement version may be prepared and reviewed while the currently
-- published version remains visible and open-ended.
SET ROLE authenticated;
SET request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
SET request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000001","app_metadata":{"platform_tax_admin":true}}';

SELECT public.tax_admin_create_version(
  current_setting('kasbeman.tax_admin_document_id')::uuid,
  2,
  '2026-06-01',
  null,
  current_setting('kasbeman.tax_admin_source_id')::uuid,
  'https://example.gov.test/tax-admin-source/document-v2',
  repeat('e',64),
  current_setting('kasbeman.tax_admin_version_id')::uuid
) AS tax_admin_version_2_id \gset
SELECT set_config('kasbeman.tax_admin_version_2_id', :'tax_admin_version_2_id', false);

SELECT public.tax_admin_add_provision(
  current_setting('kasbeman.tax_admin_version_2_id')::uuid,
  null,
  'article',
  'CI-ADMIN-2',
  'ماده مصنوعی نسخه دوم',
  'این متن ساختگی برای آزمون جایگزینی نسخه منتشرشده است.',
  'ماده مصنوعی نسخه دوم',
  1
);

SELECT public.tax_admin_submit_document(
  current_setting('kasbeman.tax_admin_document_id')::uuid
);

DO $tax_version_still_live$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.tax_legal_versions
    WHERE id=current_setting('kasbeman.tax_admin_version_id')::uuid
      AND published_at IS NOT NULL AND valid_until IS NULL
  ) THEN
    RAISE EXCEPTION 'Existing published legal version was closed before replacement publication';
  END IF;
END
$tax_version_still_live$;

RESET ROLE;
SET ROLE authenticated;
SET request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
SET request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000002","app_metadata":{"platform_tax_admin":true}}';

SELECT public.tax_admin_review_version(
  current_setting('kasbeman.tax_admin_version_2_id')::uuid,
  'approved',
  'بازبینی مستقل نسخه دوم'
);
SELECT public.tax_admin_publish_version(
  current_setting('kasbeman.tax_admin_version_2_id')::uuid
);

DO $tax_version_supersession_test$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.tax_legal_versions
    WHERE id=current_setting('kasbeman.tax_admin_version_id')::uuid
      AND valid_until='2026-06-01'
      AND published_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Previous published version was not closed at replacement effective date';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.tax_legal_versions
    WHERE id=current_setting('kasbeman.tax_admin_version_2_id')::uuid
      AND review_status='verified' AND published_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Replacement legal version was not published';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.tax_legal_versions a
    join public.tax_legal_versions b
      on b.document_id=a.document_id and b.id<>a.id
     and daterange(a.valid_from,a.valid_until,'[)') &&
         daterange(b.valid_from,b.valid_until,'[)')
    WHERE a.document_id=current_setting('kasbeman.tax_admin_document_id')::uuid
      AND a.published_at IS NOT NULL AND b.published_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Published legal version periods overlap';
  END IF;
END
$tax_version_supersession_test$;

RESET ROLE;
