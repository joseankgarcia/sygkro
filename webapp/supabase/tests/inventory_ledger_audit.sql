-- Isolated PostgreSQL/Supabase integration fixture. All test data rolls back.
BEGIN;

DO $$
DECLARE
  marker text := gen_random_uuid()::text;
  actor uuid := gen_random_uuid();
  guest uuid := gen_random_uuid();
  shelf uuid;
  destination uuid;
  uom smallint;
  item uuid;
  zero_item uuid;
  unassigned_item uuid;
  request_key uuid := gen_random_uuid();
  movement_key uuid := gen_random_uuid();
  transfer_key uuid := gen_random_uuid();
  draft jsonb;
  created jsonb;
BEGIN
  INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
    (actor, 'manager-' || marker || '@example.com', now()),
    (guest, 'guest-' || marker || '@example.com', now());
  UPDATE public.app_users SET role_code = 'manager', display_name = 'Jane Lee' WHERE user_id = actor;
  INSERT INTO public.units_of_measure(code,name) VALUES ('TEST_' || marker, 'Test ' || marker)
    RETURNING uom_id INTO uom;
  INSERT INTO public.locations(location_code,location_name,location_type)
    VALUES ('TEST_' || marker,'Shelf','storage') RETURNING location_id INTO shelf;
  INSERT INTO public.locations(location_code,location_name,location_type)
    VALUES ('DEST_' || marker,'Destination','storage') RETURNING location_id INTO destination;
  draft := jsonb_build_object('name','Paper cups','sku','AUDIT_' || marker,
    'unit','TEST_' || marker,'location_id',shelf,'quantity',5,'status','active',
    'cost',1,'selling_price',2,'reorder_level',0,'reorder_quantity',1,
    'initial_stock_reference','PO-' || marker,'inventory_change_reason','Initial delivery');

  PERFORM set_config('request.jwt.claim.sub', guest::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.save_product_with_inventory(draft, NULL, NULL, 'JL', NULL, request_key, 'manual_ui');
    RAISE SQLSTATE 'XX000' USING MESSAGE = 'Guest product creation succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.record_inventory_movement(
      gen_random_uuid(),shelf,uom,'adjustment',1,'Count','physical_count',NULL,NULL,'JL',
      NULL,NULL,NULL,gen_random_uuid(),'manual_ui');
    RAISE SQLSTATE 'XX000' USING MESSAGE = 'Guest adjustment succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  PERFORM set_config('request.jwt.claim.sub', actor::text, true);
  created := public.save_product_with_inventory(draft, NULL, NULL, ' JL ', NULL, request_key, 'manual_ui');
  IF created IS DISTINCT FROM public.save_product_with_inventory(draft, NULL, NULL, ' JL ', NULL, request_key, 'manual_ui') THEN
    RAISE EXCEPTION 'Creation retry must return the original position';
  END IF;
  item := (created->>'product_id')::uuid;
  zero_item := (public.save_product_with_inventory(
    draft || jsonb_build_object('name','Zero stock cups','sku','ZERO_' || marker,'quantity',0), NULL, NULL, 'JL', NULL, gen_random_uuid(), 'manual_ui')->>'product_id')::uuid;
  unassigned_item := (public.save_product_with_inventory(
    draft || jsonb_build_object('name','Unassigned cups','sku','UNASSIGNED_' || marker,'quantity',0,'location_id',NULL), NULL, NULL, 'JL', NULL, gen_random_uuid(), 'manual_ui')->>'product_id')::uuid;
  IF has_table_privilege('authenticated','public.inventory_events','INSERT')
    OR has_table_privilege('authenticated','public.inventory_events','UPDATE')
    OR has_table_privilege('authenticated','public.inventory_events','DELETE')
    OR has_table_privilege('authenticated','public.products','INSERT') THEN
    RAISE EXCEPTION 'Browser table grants can bypass trusted write boundaries';
  END IF;
  BEGIN
    PERFORM public.record_inventory_movement(
      item,shelf,uom,'adjustment',2,E' \t\n','physical_count',NULL,NULL,'JL',
      NULL,NULL,NULL,gen_random_uuid(),'manual_ui');
    RAISE SQLSTATE 'XX000' USING MESSAGE = 'Whitespace-only reason was accepted';
  EXCEPTION WHEN SQLSTATE '22023' OR raise_exception THEN NULL;
  END;
  BEGIN
    PERFORM public.record_inventory_movement(
      item,shelf,uom,'stock_out',1,'Dispatch','issue','PO-12','purchase_order',NULL,
      NULL,NULL,NULL,gen_random_uuid(),'manual_ui');
    RAISE SQLSTATE 'XX000' USING MESSAGE = 'Dispatch accepted a PO receipt reference';
  EXCEPTION WHEN SQLSTATE '22023' OR raise_exception THEN NULL;
  END;
  BEGIN
    PERFORM public.save_product_with_inventory(
      (draft - 'inventory_change_reason') || '{"quantity":2}', item,
      jsonb_build_object('location_id',shelf,'uom_id',uom,'quantity',5),
      'JL', NULL, gen_random_uuid(), 'manual_ui');
    RAISE SQLSTATE 'XX000' USING MESSAGE = 'Product edit changed stock without a reason';
  EXCEPTION WHEN SQLSTATE '22023' OR raise_exception THEN NULL;
  END;

  PERFORM public.record_inventory_movement(
    item,shelf,uom,'adjustment',3,' Shelf count ','physical_count','Sheet 2',NULL,' JL ',
    NULL,NULL,NULL,movement_key,'manual_ui');
  PERFORM public.record_inventory_movement(
    item,shelf,uom,'adjustment',3,' Shelf count ','physical_count','Sheet 2',NULL,' JL ',
    NULL,NULL,NULL,movement_key,'manual_ui');
  BEGIN
    PERFORM public.record_inventory_movement(
      item,shelf,uom,'adjustment',4,'Shelf count','physical_count','Sheet 2',NULL,'JL',
      NULL,NULL,NULL,movement_key,'manual_ui');
    RAISE SQLSTATE 'XX000' USING MESSAGE = 'Request ID accepted a different adjustment';
  EXCEPTION WHEN SQLSTATE '22023' THEN NULL;
  END;
  PERFORM public.record_inventory_movement(
    item,shelf,uom,'stock_in',2,'Received against PO','receiving','PO-12','purchase_order',NULL,
    NULL,NULL,NULL,gen_random_uuid(),'manual_ui');
  PERFORM public.transfer_inventory(item,uom,shelf,destination,1,transfer_key,current_date,'Transfer to destination');
  PERFORM public.transfer_inventory(item,uom,shelf,destination,1,transfer_key,current_date,'Transfer to destination');
  PERFORM public.save_product_with_inventory(draft || '{"name":"Renamed cups","quantity":4}', item,
    jsonb_build_object('location_id',shelf,'uom_id',uom,'quantity',4), NULL, NULL, gen_random_uuid(), 'manual_ui');
  RESET ROLE;

  IF (SELECT count(*) FROM public.inventory_events WHERE product_id = item) <> 5 THEN
    RAISE EXCEPTION 'Expected one initial entry, count, receipt, and transfer pair';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.inventory_events WHERE product_id = item AND event_type = 'INITIAL'
    AND quantity_delta = 5 AND reference IS NOT NULL AND reference_type = 'initial'
    AND notes = 'Initial delivery' AND product_name = 'Paper cups' AND product_sku = upper('AUDIT_' || marker)
    AND initials = 'JL' AND recorded_by_initials = 'JL' AND recorded_by = actor AND actor_name = 'Jane Lee'
    AND source = 'manual_ui' AND recorded_at BETWEEN transaction_timestamp() AND clock_timestamp()) THEN
    RAISE EXCEPTION 'Initial entry failed to retain its original audit metadata';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.inventory_events WHERE product_id = zero_item AND event_type = 'INITIAL'
    AND quantity_delta = 0 AND quantity_before = 0 AND quantity_after = 0) THEN
    RAISE EXCEPTION 'Assigned zero-stock product must have a zero-delta position entry';
  END IF;
  IF EXISTS (SELECT 1 FROM public.inventory_events WHERE product_id = unassigned_item)
    OR NOT EXISTS (SELECT 1 FROM public.audit_log WHERE record_id = unassigned_item::text
      AND actor_id = actor AND new_data->>'event_type' = 'product_creation_without_location'
      AND new_data->>'initials' = 'JL' AND new_data->>'reference_type' = 'initial') THEN
    RAISE EXCEPTION 'Unassigned zero-stock creation must be recorded without a stock movement';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.inventory_events WHERE product_id = item AND event_type = 'COUNT'
    AND quantity_before = 5 AND quantity_after = 3 AND notes = 'Shelf count'
    AND reference = 'Sheet 2' AND reference_type = 'adjustment' AND initials = 'JL' AND recorded_by = actor) THEN
    RAISE EXCEPTION 'Manual audit details are missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.inventory_events WHERE product_id = item AND event_type = 'RECEIVE'
    AND reference_type = 'purchase_order' AND reference = 'PO-12') THEN
    RAISE EXCEPTION 'Receipt failed to retain PO reference';
  END IF;
  IF (SELECT quantity_on_hand FROM public.inventory_levels WHERE product_id = item AND location_id = shelf AND uom_id = uom) IS DISTINCT FROM 4
    OR (SELECT quantity_on_hand FROM public.inventory_levels WHERE product_id = item AND location_id = destination AND uom_id = uom) IS DISTINCT FROM 1 THEN
    RAISE EXCEPTION 'Balances diverged from signed ledger events';
  END IF;
END $$;

ROLLBACK;
