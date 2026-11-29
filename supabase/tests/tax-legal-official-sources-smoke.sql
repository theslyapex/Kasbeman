\set ON_ERROR_STOP on

DO $tax_official_sources_test$
DECLARE
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count
  FROM public.tax_legal_sources
  WHERE canonical_url IN (
    'https://www.intamedia.ir/',
    'https://tax.gov.ir/',
    'https://tp.tax.gov.ir/',
    'https://qavanin.ir/',
    'https://rrk.ir/'
  );

  IF v_count <> 5 THEN
    RAISE EXCEPTION 'Expected five official Iranian tax/legal source entries, found %',v_count;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.tax_legal_sources
    WHERE canonical_url IN (
      'https://www.intamedia.ir/',
      'https://qavanin.ir/',
      'https://rrk.ir/'
    )
      AND (not is_primary_source or trust_level <> 'official' or not is_active)
  ) THEN
    RAISE EXCEPTION 'A primary official source is incorrectly classified';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.tax_legal_sources
    WHERE canonical_url IN (
      'https://tax.gov.ir/',
      'https://tp.tax.gov.ir/'
    )
      AND (is_primary_source or trust_level <> 'official' or not is_active)
  ) THEN
    RAISE EXCEPTION 'A supporting official portal must not be treated as the legal text itself';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.tax_legal_sources
    WHERE canonical_url IN (
      'https://www.intamedia.ir/',
      'https://tax.gov.ir/',
      'https://tp.tax.gov.ir/',
      'https://qavanin.ir/',
      'https://rrk.ir/'
    ) AND (source_scope='' OR char_length(source_scope)>1000)
  ) THEN
    RAISE EXCEPTION 'Official source scope metadata is missing or invalid';
  END IF;
END
$tax_official_sources_test$;
