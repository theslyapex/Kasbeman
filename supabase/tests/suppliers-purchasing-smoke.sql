\set ON_ERROR_STOP on

DO $$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.suppliers'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.purchase_orders'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.purchase_order_items'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.purchase_receipts'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.purchase_receipt_items'::regclass) THEN
    RAISE EXCEPTION 'RLS is disabled on a purchasing table';
  END IF;
  IF has_table_privilege('anon', 'public.suppliers', 'SELECT')
     OR has_table_privilege('anon', 'public.purchase_orders', 'INSERT')
     OR has_table_privilege('anon', 'public.purchase_receipts', 'SELECT') THEN
    RAISE EXCEPTION 'anon unexpectedly has purchasing table privileges';
  END IF;
  IF has_table_privilege('authenticated', 'public.purchase_receipts', 'INSERT')
     OR has_table_privilege('authenticated', 'public.purchase_receipts', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.purchase_receipts', 'DELETE')
     OR has_table_privilege('authenticated', 'public.purchase_receipt_items', 'INSERT') THEN
    RAISE EXCEPTION 'Receipt records must only be written by the secured RPC';
  END IF;
  IF has_function_privilege('anon', 'public.create_purchase_order_draft(uuid,uuid,uuid,uuid,text,jsonb,date,date,text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.create_purchase_order_draft(uuid,uuid,uuid,uuid,text,jsonb,date,date,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.submit_purchase_order(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.receive_purchase_order(uuid,uuid,jsonb,text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.submit_purchase_order(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.receive_purchase_order(uuid,uuid,jsonb,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Purchase RPC execution grants are incorrect';
  END IF;
END
$$;

INSERT INTO auth.users (id, raw_user_meta_data)
VALUES ('10000000-0000-4000-8000-000000000007', '{"full_name":"Kasbeman Purchasing Test Owner"}');

SET ROLE authenticated;
SET request.jwt.claim.sub = '10000000-0000-4000-8000-000000000007';

SELECT public.create_business('کسب‌وکار خرید آزمایشی', 'kasbeman-ci-purchasing') AS business_id \gset
SELECT id AS branch_id FROM public.branches
WHERE business_id = :'business_id'::uuid AND is_primary \gset
SELECT id AS warehouse_id FROM public.warehouses
WHERE business_id = :'business_id'::uuid AND is_default \gset

INSERT INTO public.suppliers (business_id, name, phone, created_by)
VALUES (:'business_id'::uuid, 'تأمین‌کننده آزمایشی', '02100000000', auth.uid())
RETURNING id AS supplier_id \gset

INSERT INTO public.products
  (business_id, name, product_type, unit_name, purchase_price, sale_price, created_by)
VALUES
  (:'business_id'::uuid, 'کالای خرید آزمایشی', 'goods', 'عدد', 12, 20, auth.uid())
RETURNING id AS product_id \gset

SELECT public.create_purchase_order_draft(
  :'business_id'::uuid,
  :'branch_id'::uuid,
  :'warehouse_id'::uuid,
  :'supplier_id'::uuid,
  'PO-CI-001',
  jsonb_build_array(jsonb_build_object(
    'product_id', :'product_id'::uuid, 'quantity', 5, 'unit_cost', 12
  )),
  current_date,
  current_date,
  'سفارش آزمایشی CI'
) AS purchase_order_id \gset
SELECT id AS purchase_order_item_id FROM public.purchase_order_items
WHERE business_id = :'business_id'::uuid
  AND purchase_order_id = :'purchase_order_id'::uuid \gset

SELECT set_config('kasbeman.purchasing_business_id', :'business_id', false);
SELECT set_config('kasbeman.purchasing_branch_id', :'branch_id', false);
SELECT set_config('kasbeman.purchasing_warehouse_id', :'warehouse_id', false);
SELECT set_config('kasbeman.purchasing_product_id', :'product_id', false);
SELECT set_config('kasbeman.purchasing_order_id', :'purchase_order_id', false);
SELECT set_config('kasbeman.purchasing_order_item_id', :'purchase_order_item_id', false);

SELECT public.submit_purchase_order(:'purchase_order_id'::uuid);
SELECT public.receive_purchase_order(
  :'purchase_order_id'::uuid,
  '20000000-0000-4000-8000-000000000071',
  jsonb_build_array(jsonb_build_object(
    'purchase_order_item_id', :'purchase_order_item_id'::uuid, 'quantity', 3
  )),
  'دریافت مرحله اول'
) AS receipt_id \gset

SELECT public.receive_purchase_order(
  :'purchase_order_id'::uuid,
  '20000000-0000-4000-8000-000000000071',
  jsonb_build_array(jsonb_build_object(
    'purchase_order_item_id', :'purchase_order_item_id'::uuid, 'quantity', 3
  )),
  'دریافت مرحله اول'
) AS retry_receipt_id \gset
SELECT set_config('kasbeman.purchasing_receipt_id', :'receipt_id', false);
SELECT set_config('kasbeman.purchasing_retry_receipt_id', :'retry_receipt_id', false);

DO $$
BEGIN
  IF current_setting('kasbeman.purchasing_receipt_id')
     <> current_setting('kasbeman.purchasing_retry_receipt_id') THEN
    RAISE EXCEPTION 'Idempotent receipt retry returned a different receipt';
  END IF;
  IF (SELECT quantity_on_hand FROM public.stock_balances
      WHERE business_id = current_setting('kasbeman.purchasing_business_id')::uuid
        AND warehouse_id = current_setting('kasbeman.purchasing_warehouse_id')::uuid
        AND product_id = current_setting('kasbeman.purchasing_product_id')::uuid) <> 3 THEN
    RAISE EXCEPTION 'Partial receipt was not posted exactly once to stock';
  END IF;
  IF (SELECT received_quantity FROM public.purchase_order_items
      WHERE id = current_setting('kasbeman.purchasing_order_item_id')::uuid) <> 3 THEN
    RAISE EXCEPTION 'Partial receipt quantity was not recorded on the order line';
  END IF;
  IF (SELECT status FROM public.purchase_orders
      WHERE id = current_setting('kasbeman.purchasing_order_id')::uuid) <> 'partially_received' THEN
    RAISE EXCEPTION 'Purchase order did not enter partially_received state';
  END IF;
  IF (SELECT count(*) FROM public.purchase_receipts
      WHERE purchase_order_id = current_setting('kasbeman.purchasing_order_id')::uuid) <> 1 THEN
    RAISE EXCEPTION 'Duplicate retry created an extra receipt';
  END IF;
END
$$;

SELECT public.receive_purchase_order(
  :'purchase_order_id'::uuid,
  '20000000-0000-4000-8000-000000000072',
  jsonb_build_array(jsonb_build_object(
    'purchase_order_item_id', :'purchase_order_item_id'::uuid, 'quantity', 2
  )),
  'دریافت مرحله دوم'
);

DO $$
BEGIN
  IF (SELECT quantity_on_hand FROM public.stock_balances
      WHERE business_id = current_setting('kasbeman.purchasing_business_id')::uuid
        AND warehouse_id = current_setting('kasbeman.purchasing_warehouse_id')::uuid
        AND product_id = current_setting('kasbeman.purchasing_product_id')::uuid) <> 5 THEN
    RAISE EXCEPTION 'Second partial receipt did not complete stock quantity';
  END IF;
  IF (SELECT received_quantity FROM public.purchase_order_items
      WHERE id = current_setting('kasbeman.purchasing_order_item_id')::uuid) <> 5 THEN
    RAISE EXCEPTION 'Received quantity did not reach ordered quantity';
  END IF;
  IF (SELECT status FROM public.purchase_orders
      WHERE id = current_setting('kasbeman.purchasing_order_id')::uuid) <> 'received' THEN
    RAISE EXCEPTION 'Fully received order did not enter received state';
  END IF;
  IF (SELECT count(*) FROM public.stock_movements
      WHERE business_id = current_setting('kasbeman.purchasing_business_id')::uuid
        AND reference_type = 'purchase_receipt') <> 2 THEN
    RAISE EXCEPTION 'Each receipt should create one stock-ledger movement';
  END IF;
END
$$;

DO $$
BEGIN
  BEGIN
    PERFORM public.receive_purchase_order(
      current_setting('kasbeman.purchasing_order_id')::uuid,
      '20000000-0000-4000-8000-000000000073',
      jsonb_build_array(jsonb_build_object(
        'purchase_order_item_id', current_setting('kasbeman.purchasing_order_item_id')::uuid,
        'quantity', 1
      )),
      'دریافت بیش از سفارش'
    );
    RAISE EXCEPTION 'A fully received order accepted extra quantity';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  IF (SELECT quantity_on_hand FROM public.stock_balances
      WHERE business_id = current_setting('kasbeman.purchasing_business_id')::uuid
        AND warehouse_id = current_setting('kasbeman.purchasing_warehouse_id')::uuid
        AND product_id = current_setting('kasbeman.purchasing_product_id')::uuid) <> 5 THEN
    RAISE EXCEPTION 'Rejected over-receipt changed stock';
  END IF;
END
$$;

RESET ROLE;
