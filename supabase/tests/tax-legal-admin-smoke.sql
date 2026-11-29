\set ON_ERROR_STOP on

-- Platform legal administration is granted only by server-managed JWT app_metadata.
-- User 100...001 creates a synthetic document; user 100...002 reviews it.
SET ROLE authenticated;
SET request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
SET request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000001","app_metadata":{"platform_tax_admin":true}}';

DO $tax_admin_claim_test$
BEGIN
  IF NOT public.tax_admin_is_enabled() THEN
    RAISE EXCEPTION 'Platform tax admin claim was not recognized';
  END IF;
END
$tax_admin_claim_test$;

SELECT public.tax_admin_create_source(
  'منبع رسمی مصنوعی پنل مدیریت',
  'مرجع رسمی آزمایشی',
  'official_document',
  'https://example.gov.test/tax-admin-source',
  true,
  'official'
) AS tax_admin_source_id \gset
SELECT set_config('kasbeman.tax_admin_source_id', :'tax_admin_source_id', false);

SELECT public.tax_admin_create_document(
  'other',
  'سند مصنوعی گردش بازبینی',
  'مرجع رسمی آزمایشی',
  'CI-ADMIN-001',
  'CI-TAX-ADMIN-WORKFLOW',
  '2026-01-01',
  '2026-01-02',
  current_setting('kasbeman.tax_admin_source_id')::uuid
) AS tax_admin_document_id \gset
SELECT set_config('kasbeman.tax_admin_document_id', :'tax_admin_document_id', false);

SELECT public.tax_admin_create_version(
  current_setting('kasbeman.tax_admin_document_id')::uuid,
  1,
  '2026-01-01',
  null,
  current_setting('kasbeman.tax_admin_source_id')::uuid,
  'https://example.gov.test/tax-admin-source/document-v1',
  repeat('d',64),
  null
) AS tax_admin_version_id \gset
SELECT set_config('kasbeman.tax_admin_version_id', :'tax_admin_version_id', false);

SELECT public.tax_admin_add_provision(
  current_setting('kasbeman.tax_admin_version_id')::uuid,
  null,
  'article',
  'CI-ADMIN-1',
  'ماده مصنوعی آزمون مدیریت',
  'این متن کاملاً ساختگی و فقط برای آزمون گردش بازبینی است.',
  'ماده مصنوعی آزمون مدیریت',
  1
);

SELECT public.tax_admin_submit_document(
  current_setting('kasbeman.tax_admin_document_id')::uuid
);

-- The author must not approve their own legal content.
DO $tax_admin_separation_test$
BEGIN
  BEGIN
    PERFORM public.tax_admin_review_version(
      current_setting('kasbeman.tax_admin_version_id')::uuid,
      'approved',
      'تست عدم تأیید توسط ثبت‌کننده'
    );
    RAISE EXCEPTION 'A legal content author approved their own version';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END
$tax_admin_separation_test$;

RESET ROLE;
SET ROLE authenticated;
SET request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
SET request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000002","app_metadata":{"platform_tax_admin":true}}';

SELECT public.tax_admin_review_version(
  current_setting('kasbeman.tax_admin_version_id')::uuid,
  'approved',
  'تأیید مصنوعی توسط بازبین مستقل'
);
SELECT public.tax_admin_publish_version(
  current_setting('kasbeman.tax_admin_version_id')::uuid
);

-- Inspect private review history with the privileged test connection; it is not exposed to authenticated clients.
RESET ROLE;

DO $tax_admin_publish_test$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.tax_legal_documents
    WHERE id=current_setting('kasbeman.tax_admin_document_id')::uuid
      AND lifecycle_status='published'
  ) THEN
    RAISE EXCEPTION 'Approved legal document was not published';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.tax_legal_versions
    WHERE id=current_setting('kasbeman.tax_admin_version_id')::uuid
      AND review_status='verified' AND published_at IS NOT NULL
      AND reviewed_by='10000000-0000-4000-8000-000000000002'
  ) THEN
    RAISE EXCEPTION 'Published legal version has no independent review record';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM private.tax_content_reviews
    WHERE entity_id=current_setting('kasbeman.tax_admin_version_id')::uuid
      AND reviewer_user_id='10000000-0000-4000-8000-000000000002'
      AND decision='approved'
  ) THEN
    RAISE EXCEPTION 'Legal review history was not persisted';
  END IF;
END
$tax_admin_publish_test$;

-- A normal authenticated user can read the published law but cannot create or
-- approve legal records even if the RPC endpoint is callable.
RESET ROLE;
SET ROLE authenticated;
SET request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
SET request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000002","app_metadata":{"platform_tax_admin":false}}';

DO $tax_admin_denial_test$
BEGIN
  IF public.tax_admin_is_enabled() THEN
    RAISE EXCEPTION 'Non-admin JWT was treated as a platform tax admin';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.tax_legal_documents
    WHERE id=current_setting('kasbeman.tax_admin_document_id')::uuid
  ) THEN
    RAISE EXCEPTION 'Published legal document is not visible to authenticated readers';
  END IF;
  BEGIN
    PERFORM public.tax_admin_create_source(
      'منبع غیرمجاز',
      'آزمایش',
      'official_document',
      'https://example.gov.test/tax-admin-denied',
      true,
      'official'
    );
    RAISE EXCEPTION 'Non-admin user created a legal source';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END
$tax_admin_denial_test$;

RESET ROLE;
