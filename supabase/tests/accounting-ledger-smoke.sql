\set ON_ERROR_STOP on

DO $accounting_test$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.accounting_accounts'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.accounting_journal_entries'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.accounting_journal_lines'::regclass) THEN
    RAISE EXCEPTION 'RLS is disabled on an accounting table';
  END IF;

  IF has_table_privilege('anon', 'public.accounting_accounts', 'SELECT')
     OR has_table_privilege('anon', 'public.accounting_journal_entries', 'INSERT')
     OR has_table_privilege('anon', 'public.accounting_journal_lines', 'SELECT') THEN
    RAISE EXCEPTION 'anon unexpectedly has accounting table privileges';
  END IF;

  IF has_function_privilege('anon', 'public.create_accounting_journal_draft(uuid,text,date,text,jsonb)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.post_accounting_journal_entry(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.create_accounting_journal_draft(uuid,text,date,text,jsonb)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.post_accounting_journal_entry(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.get_accounting_trial_balance(uuid,date,date)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.get_accounting_trial_balance(uuid,date,date)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Accounting RPC execution grants are incorrect';
  END IF;
END
$accounting_test$;

INSERT INTO auth.users (id, raw_user_meta_data)
VALUES ('10000000-0000-4000-8000-000000000008', '{"full_name":"Kasbeman Accounting Test Owner"}');

SET ROLE authenticated;
SET request.jwt.claim.sub = '10000000-0000-4000-8000-000000000008';

SELECT public.create_business('کسب‌وکار حسابداری آزمایشی', 'kasbeman-ci-accounting') AS business_id \gset

SELECT id AS cash_account_id
FROM public.accounting_accounts
WHERE business_id = :'business_id'::uuid AND account_code = '1010' \gset

SELECT id AS payable_account_id
FROM public.accounting_accounts
WHERE business_id = :'business_id'::uuid AND account_code = '2010' \gset

SELECT id AS capital_account_id
FROM public.accounting_accounts
WHERE business_id = :'business_id'::uuid AND account_code = '3010' \gset

SELECT set_config('kasbeman.accounting_business_id', :'business_id', false);
SELECT set_config('kasbeman.accounting_cash_account_id', :'cash_account_id', false);
SELECT set_config('kasbeman.accounting_payable_account_id', :'payable_account_id', false);
SELECT set_config('kasbeman.accounting_capital_account_id', :'capital_account_id', false);

DO $accounting_test$
BEGIN
  IF (SELECT count(*) FROM public.accounting_accounts
      WHERE business_id = current_setting('kasbeman.accounting_business_id')::uuid) <> 12 THEN
    RAISE EXCEPTION 'Default chart of accounts was not seeded with all expected accounts';
  END IF;
END
$accounting_test$;

DO $accounting_test$
BEGIN
  BEGIN
    PERFORM public.create_accounting_journal_draft(
      current_setting('kasbeman.accounting_business_id')::uuid,
      'ACC-CI-BAD-PRECISION',
      current_date,
      'سند دارای دقت اعشاری نامعتبر',
      jsonb_build_array(
        jsonb_build_object('account_id', current_setting('kasbeman.accounting_cash_account_id')::uuid, 'debit', '1.234', 'credit', '0'),
        jsonb_build_object('account_id', current_setting('kasbeman.accounting_capital_account_id')::uuid, 'debit', '0', 'credit', '1.234')
      )
    );
    RAISE EXCEPTION 'A journal with more than two decimal places was accepted';
  EXCEPTION WHEN invalid_parameter_value THEN
    NULL;
  END;
END
$accounting_test$;

INSERT INTO public.accounting_accounts
  (business_id, account_code, name, account_type, normal_balance, created_by)
VALUES
  (current_setting('kasbeman.accounting_business_id')::uuid, '9000', 'حساب آزمایشی والد', 'asset', 'debit', auth.uid())
RETURNING id AS test_parent_account_id \gset

INSERT INTO public.accounting_accounts
  (business_id, parent_id, account_code, name, account_type, normal_balance, created_by)
VALUES
  (current_setting('kasbeman.accounting_business_id')::uuid, :'test_parent_account_id'::uuid, '9010', 'حساب آزمایشی فرزند', 'asset', 'debit', auth.uid())
RETURNING id AS test_child_account_id \gset

SELECT set_config('kasbeman.test_parent_account_id', :'test_parent_account_id', false);
SELECT set_config('kasbeman.test_child_account_id', :'test_child_account_id', false);

DO $accounting_test$
BEGIN
  BEGIN
    UPDATE public.accounting_accounts
    SET parent_id = current_setting('kasbeman.test_child_account_id')::uuid
    WHERE id = current_setting('kasbeman.test_parent_account_id')::uuid;
    RAISE EXCEPTION 'A circular account hierarchy was accepted';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
END
$accounting_test$;

SELECT public.create_accounting_journal_draft(
  :'business_id'::uuid,
  'ACC-CI-001',
  current_date,
  'سند آزمایشی نامتوازن',
  jsonb_build_array(
    jsonb_build_object('account_id', :'cash_account_id'::uuid, 'debit', '100.25', 'credit', '0', 'description', 'بدهکار آزمایشی'),
    jsonb_build_object('account_id', :'capital_account_id'::uuid, 'debit', '0', 'credit', '90.15', 'description', 'بستانکار آزمایشی')
  )
) AS journal_entry_id \gset

SELECT set_config('kasbeman.accounting_entry_id', :'journal_entry_id', false);
SELECT set_config('kasbeman.accounting_cash_account_id', :'cash_account_id', false);
SELECT set_config('kasbeman.accounting_payable_account_id', :'payable_account_id', false);

DO $accounting_test$
BEGIN
  BEGIN
    PERFORM public.post_accounting_journal_entry(
      current_setting('kasbeman.accounting_entry_id')::uuid
    );
    RAISE EXCEPTION 'An unbalanced journal was posted';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  IF (SELECT status FROM public.accounting_journal_entries
      WHERE id = current_setting('kasbeman.accounting_entry_id')::uuid) <> 'draft' THEN
    RAISE EXCEPTION 'Rejected posting changed the journal status';
  END IF;
END
$accounting_test$;

INSERT INTO public.accounting_journal_lines
  (business_id, journal_entry_id, line_number, account_id, description, debit, credit)
VALUES (
  current_setting('kasbeman.accounting_business_id')::uuid,
  current_setting('kasbeman.accounting_entry_id')::uuid,
  3,
  current_setting('kasbeman.accounting_payable_account_id')::uuid,
  'تکمیل تراز سند',
  0,
  10.10
);

SELECT public.post_accounting_journal_entry(
  current_setting('kasbeman.accounting_entry_id')::uuid
);

DO $accounting_test$
DECLARE
  v_status text;
  v_debit numeric(18,2);
  v_credit numeric(18,2);
  v_report_debit numeric(18,2);
  v_report_credit numeric(18,2);
BEGIN
  SELECT status INTO v_status
  FROM public.accounting_journal_entries
  WHERE id = current_setting('kasbeman.accounting_entry_id')::uuid;

  SELECT sum(debit), sum(credit) INTO v_debit, v_credit
  FROM public.accounting_journal_lines
  WHERE journal_entry_id = current_setting('kasbeman.accounting_entry_id')::uuid;

  IF v_status <> 'posted' OR v_debit <> 100.25 OR v_credit <> 100.25 THEN
    RAISE EXCEPTION 'Balanced journal did not post with matching debit and credit totals';
  END IF;

  SELECT sum(report.debit_total), sum(report.credit_total)
    INTO v_report_debit, v_report_credit
  FROM public.get_accounting_trial_balance(
    current_setting('kasbeman.accounting_business_id')::uuid,
    current_date,
    current_date
  ) report;

  IF v_report_debit <> 100.25 OR v_report_credit <> 100.25 THEN
    RAISE EXCEPTION 'Trial balance report totals do not match posted journal totals';
  END IF;

  BEGIN
    PERFORM * FROM public.get_accounting_trial_balance(
      current_setting('kasbeman.accounting_business_id')::uuid,
      current_date,
      current_date - 1
    );
    RAISE EXCEPTION 'Trial balance accepted an invalid date range';
  EXCEPTION WHEN invalid_parameter_value THEN
    NULL;
  END;

  -- Direct immutability checks run as the database owner after RESET ROLE below.
END
$accounting_test$;

RESET ROLE;

-- Run trigger-level immutability assertions with a role that can see the rows.
-- Under the authenticated role, RLS may hide the posted row and make UPDATE a
-- no-op, which would not exercise the database guard trigger at all.
DO $accounting_immutability_test$
BEGIN
  BEGIN
    UPDATE public.accounting_journal_lines
    SET description = 'تغییر غیرمجاز'
    WHERE journal_entry_id = current_setting('kasbeman.accounting_entry_id')::uuid
      AND line_number = 1;
    RAISE EXCEPTION 'A posted journal line was modified';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN
    NULL;
  END;

  BEGIN
    UPDATE public.accounting_journal_entries
    SET description = 'تغییر غیرمجاز'
    WHERE id = current_setting('kasbeman.accounting_entry_id')::uuid;
    RAISE EXCEPTION 'A posted journal entry was modified';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN
    NULL;
  END;
END
$accounting_immutability_test$;

DO $accounting_test$
BEGIN
  IF (SELECT count(*) FROM private.accounting_audit_log
      WHERE business_id = current_setting('kasbeman.accounting_business_id')::uuid
        AND journal_entry_id = current_setting('kasbeman.accounting_entry_id')::uuid) < 4 THEN
    RAISE EXCEPTION 'Accounting journal audit events were not recorded';
  END IF;

  IF (SELECT count(*) FROM private.accounting_audit_log
      WHERE business_id = current_setting('kasbeman.accounting_business_id')::uuid
        AND entity_type = 'accounting_accounts') < 14 THEN
    RAISE EXCEPTION 'Accounting chart changes were not audited';
  END IF;
END
$accounting_test$;
