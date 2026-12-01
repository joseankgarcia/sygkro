-- Preserve the original ledger and balance processor. All browser writes go
-- through permission-checked RPCs so the audit fields have a single boundary.
BEGIN;
SET LOCAL lock_timeout = '3s';

ALTER TABLE public.inventory_events
  ADD COLUMN product_name TEXT,
  ADD COLUMN product_sku TEXT,
  ADD COLUMN actor_name TEXT,
  ADD COLUMN initials TEXT,
  ADD COLUMN reference_type TEXT,
  ADD CONSTRAINT inventory_events_reference_type_valid CHECK (
    reference_type IS NULL OR reference_type IN ('initial', 'adjustment', 'purchase_order', 'transfer', 'other')
  ) NOT VALID,
  ADD CONSTRAINT inventory_events_reference_fields_valid CHECK (
    CASE reference_type
      WHEN 'initial' THEN event_type = 'INITIAL' AND coalesce(char_length(initials), 0) BETWEEN 1 AND 12
        AND coalesce(char_length(reference), 0) BETWEEN 1 AND 120
      WHEN 'adjustment' THEN event_type IN ('COUNT', 'ADJUST') AND coalesce(char_length(initials), 0) BETWEEN 1 AND 12
        AND coalesce(char_length(notes), 0) BETWEEN 1 AND 1000
      WHEN 'purchase_order' THEN event_type = 'RECEIVE' AND coalesce(char_length(reference), 0) BETWEEN 1 AND 120
      ELSE true
    END
  ) NOT VALID;

-- This table tracks successful retries by actor and request. It is not a ledger.
CREATE TABLE private.inventory_write_requests (
  actor_id UUID NOT NULL,
  request_id UUID NOT NULL,
  operation TEXT NOT NULL,
  payload JSONB NOT NULL,
  result JSONB,
  PRIMARY KEY (actor_id, request_id)
);
REVOKE ALL ON TABLE private.inventory_write_requests FROM PUBLIC, anon, authenticated;

CREATE FUNCTION private.reserve_inventory_write(p_request_id UUID, p_operation TEXT, p_payload JSONB)
RETURNS JSONB LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  prior private.inventory_write_requests%ROWTYPE;
BEGIN
  IF p_request_id IS NULL OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'An authenticated inventory request ID is required' USING ERRCODE = '22023';
  END IF;

  INSERT INTO private.inventory_write_requests (actor_id, request_id, operation, payload)
  VALUES (auth.uid(), p_request_id, p_operation, p_payload)
  ON CONFLICT DO NOTHING;
  IF FOUND THEN RETURN NULL; END IF;

  SELECT * INTO STRICT prior FROM private.inventory_write_requests
  WHERE actor_id = auth.uid() AND request_id = p_request_id;
  IF prior.operation IS DISTINCT FROM p_operation OR prior.payload IS DISTINCT FROM p_payload THEN
    RAISE EXCEPTION 'Inventory request ID was already used with different data' USING ERRCODE = '22023';
  END IF;
  RETURN prior.result;
END;
$$;

CREATE FUNCTION private.finish_inventory_write(p_request_id UUID, p_result JSONB)
RETURNS JSONB LANGUAGE sql SET search_path = '' AS $$
  UPDATE private.inventory_write_requests SET result = p_result
  WHERE actor_id = auth.uid() AND request_id = p_request_id
  RETURNING result;
$$;

CREATE FUNCTION private.inventory_audit_text(p_text TEXT, p_label TEXT, p_max_length INTEGER, p_required BOOLEAN)
RETURNS TEXT LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
DECLARE
  -- Include Unicode spaces explicitly so validation is independent of the database locale.
  unicode_spaces TEXT := U&'\0085\00a0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200a\2028\2029\202f\205f\3000\feff';
  normalized TEXT := nullif(btrim(regexp_replace(
    translate(p_text, unicode_spaces, repeat(' ', char_length(unicode_spaces))), '[[:space:]]+', ' ', 'g')), '');
BEGIN
  IF p_required AND normalized IS NULL THEN
    RAISE EXCEPTION '% is required', p_label USING ERRCODE = '22023';
  END IF;
  IF char_length(normalized) > p_max_length THEN
    RAISE EXCEPTION '% must be at most % characters', p_label, p_max_length USING ERRCODE = '22023';
  END IF;
  RETURN normalized;
END;
$$;

-- Trigger ordering puts this after the existing product/location lock and
-- before the balance processor, which uses the trusted recording timestamp.
CREATE FUNCTION private.snapshot_inventory_event()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  NEW.recorded_at := clock_timestamp();
  IF auth.uid() IS NOT NULL THEN NEW.recorded_by := auth.uid(); END IF;
  SELECT p.product_name, p.sku INTO NEW.product_name, NEW.product_sku
  FROM public.products p WHERE p.product_id = NEW.product_id;
  SELECT u.display_name INTO NEW.actor_name FROM public.app_users u WHERE u.user_id = NEW.recorded_by;
  IF NEW.transfer_group_id IS NOT NULL AND NEW.event_type IN ('TRANSFER_IN', 'TRANSFER_OUT') THEN
    NEW.reference_type := 'transfer';
    NEW.reference := NEW.transfer_group_id::TEXT;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER a_snapshot_inventory_event BEFORE INSERT ON public.inventory_events
FOR EACH ROW EXECUTE FUNCTION private.snapshot_inventory_event();

REVOKE INSERT ON public.products, public.inventory_events FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.save_product_with_inventory(JSONB, UUID, JSONB),
  public.record_inventory_count(UUID, UUID, SMALLINT, NUMERIC, DATE, TEXT),
  public.transfer_inventory(UUID, SMALLINT, UUID, UUID, NUMERIC, DATE, TEXT)
FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.record_inventory_movement(
  p_product_id UUID, p_location_id UUID, p_uom_id SMALLINT, p_movement_type TEXT,
  p_quantity NUMERIC, p_reason TEXT, p_reference TEXT, p_reference_type TEXT, p_initials TEXT, p_request_id UUID
) RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  event_type_value TEXT;
  permission_value TEXT;
  reason_value TEXT;
  reference_value TEXT;
  reference_type_value TEXT;
  initials_value TEXT;
  event_id_value UUID;
  prior JSONB;
BEGIN
  CASE p_movement_type
    WHEN 'adjustment' THEN event_type_value := 'COUNT'; permission_value := 'inventory.count';
    WHEN 'stock_in', 'return' THEN event_type_value := 'RECEIVE'; permission_value := 'inventory.receive';
    WHEN 'stock_out', 'damaged', 'lost' THEN event_type_value := 'ISSUE'; permission_value := 'inventory.issue';
    ELSE RAISE EXCEPTION 'Unsupported movement type' USING ERRCODE = '22023';
  END CASE;
  IF NOT private.has_permission(permission_value) THEN
    RAISE EXCEPTION 'Inventory movement permission is required' USING ERRCODE = '42501';
  END IF;
  IF p_quantity IS NULL OR p_quantity < 0 OR p_quantity > 999999999.999 OR
      p_quantity <> round(p_quantity, 3) OR (p_quantity = 0 AND event_type_value <> 'COUNT') THEN
    RAISE EXCEPTION 'Invalid inventory quantity' USING ERRCODE = '22023';
  END IF;

  reason_value := private.inventory_audit_text(p_reason, 'Reason', 1000, event_type_value = 'COUNT');
  initials_value := private.inventory_audit_text(p_initials, 'Initials', 12, event_type_value = 'COUNT');
  reference_value := private.inventory_audit_text(p_reference, 'Reference', 120, p_reference_type = 'purchase_order');

  IF (p_reference_type IS NOT NULL AND p_reference_type NOT IN ('purchase_order', 'adjustment', 'other'))
     OR (p_reference_type = 'purchase_order' AND p_movement_type <> 'stock_in')
     OR (p_reference_type = 'adjustment' AND event_type_value <> 'COUNT') THEN
    RAISE EXCEPTION 'Invalid reference for this movement' USING ERRCODE = '22023';
  END IF;
  reference_type_value := CASE WHEN event_type_value = 'COUNT' THEN 'adjustment'
    WHEN reference_value IS NOT NULL THEN coalesce(p_reference_type, 'other') END;

  prior := private.reserve_inventory_write(p_request_id, 'movement',
    jsonb_build_array(p_product_id, p_location_id, p_uom_id, p_movement_type, p_quantity,
      reason_value, reference_value, reference_type_value, initials_value));
  IF prior IS NOT NULL THEN RETURN (prior #>> '{}')::UUID; END IF;

  INSERT INTO public.inventory_events (product_id, location_id, uom_id, event_type, quantity_delta,
    counted_quantity, notes, reference, reference_type, initials)
  VALUES (p_product_id, p_location_id, p_uom_id, event_type_value,
    CASE event_type_value WHEN 'ISSUE' THEN -p_quantity WHEN 'RECEIVE' THEN p_quantity END,
    CASE WHEN event_type_value = 'COUNT' THEN p_quantity END,
    reason_value, reference_value, reference_type_value, initials_value)
  RETURNING event_id INTO event_id_value;

  PERFORM private.finish_inventory_write(p_request_id, to_jsonb(event_id_value));
  RETURN event_id_value;
END;
$$;

CREATE FUNCTION public.transfer_inventory(
  p_product_id UUID, p_uom_id SMALLINT, p_from_location_id UUID, p_to_location_id UUID,
  p_quantity NUMERIC, p_request_id UUID, p_inventory_date DATE DEFAULT NULL, p_notes TEXT DEFAULT NULL
) RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  prior JSONB;
  group_id UUID;
BEGIN
  IF NOT private.has_permission('inventory.transfer') THEN
    RAISE EXCEPTION 'Inventory transfer permission is required' USING ERRCODE = '42501';
  END IF;
  IF p_quantity IS NULL OR p_quantity <= 0 OR p_quantity > 999999999.999 OR
     p_quantity <> round(p_quantity, 3) OR p_from_location_id IS NULL OR p_to_location_id IS NULL OR
     p_from_location_id = p_to_location_id THEN
    RAISE EXCEPTION 'Invalid inventory transfer' USING ERRCODE = '22023';
  END IF;
  prior := private.reserve_inventory_write(p_request_id, 'transfer',
    jsonb_build_array(p_product_id, p_uom_id, p_from_location_id, p_to_location_id, p_quantity, p_inventory_date, p_notes));
  IF prior IS NOT NULL THEN RETURN (prior #>> '{}')::UUID; END IF;

  -- Serialize inverse transfers of this product before acquiring balance locks.
  PERFORM 1 FROM public.products WHERE product_id = p_product_id FOR UPDATE;
  group_id := public.transfer_inventory(p_product_id, p_uom_id, p_from_location_id, p_to_location_id,
    p_quantity, coalesce(p_inventory_date, current_date), p_notes);
  PERFORM private.finish_inventory_write(p_request_id, to_jsonb(group_id));
  RETURN group_id;
END;
$$;

CREATE FUNCTION public.save_product_with_inventory(
  p_product JSONB,
  p_product_id UUID,
  p_original_position JSONB,
  p_initials TEXT,
  p_reason TEXT,
  p_request_id UUID
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  product_id_value UUID := p_product_id;
  new_location UUID := nullif(p_product->>'location_id', '')::UUID;
  old_location UUID := nullif(p_original_position->>'location_id', '')::UUID;
  old_uom SMALLINT := (p_original_position->>'uom_id')::SMALLINT;
  new_uom SMALLINT;
  desired_quantity NUMERIC := (p_product->>'quantity')::NUMERIC;
  expected_quantity NUMERIC := (p_original_position->>'quantity')::NUMERIC;
  actual_quantity NUMERIC := 0;
  desired_status TEXT := p_product->>'status';
  existing public.products%ROWTYPE;
  inventory_change BOOLEAN := false;
  unit_change BOOLEAN := false;
  initials_value TEXT;
  reason_value TEXT;
  prior JSONB;
  initial_reference TEXT;
BEGIN
  IF NOT private.has_permission('products.write') THEN
    RAISE EXCEPTION 'products.write permission is required' USING ERRCODE = '42501';
  END IF;
  IF desired_status IS NULL OR desired_status NOT IN ('active', 'archived', 'discontinued') THEN RAISE EXCEPTION 'Invalid product status'; END IF;
  IF desired_quantity IS NULL OR desired_quantity < 0 OR desired_quantity > 999999999.999 OR desired_quantity <> round(desired_quantity, 3) THEN
    RAISE EXCEPTION 'Quantity must be nonnegative with at most three decimal places';
  END IF;
  IF length(trim(coalesce(p_product->>'name', ''))) < 2 THEN RAISE EXCEPTION 'Product name is required'; END IF;
  IF (p_product->>'cost')::NUMERIC <> round((p_product->>'cost')::NUMERIC, 2)
     OR (p_product->>'selling_price')::NUMERIC <> round((p_product->>'selling_price')::NUMERIC, 2) THEN
    RAISE EXCEPTION 'Prices support at most two decimal places';
  END IF;
  initials_value := private.inventory_audit_text(p_initials, 'Initials', 12, p_product_id IS NULL);
  reason_value := private.inventory_audit_text(p_reason, 'Reason', 1000, false);
  prior := private.reserve_inventory_write(p_request_id, 'product',
    jsonb_build_array(p_product, p_product_id, p_original_position, initials_value, reason_value));
  IF prior IS NOT NULL THEN RETURN prior; END IF;
  IF p_product_id IS NULL THEN
    IF desired_status <> 'active' AND NOT private.has_permission('products.archive') THEN RAISE EXCEPTION 'products.archive permission is required'; END IF;
    IF desired_quantity > 0 AND new_location IS NULL THEN RAISE EXCEPTION 'Select a location for initial stock'; END IF;
    new_uom := private.resolve_phase1_uom(p_product->>'unit');
    INSERT INTO public.products(product_name, sku, barcode, description, category_id, default_uom_id)
    VALUES (trim(p_product->>'name'), upper(trim(p_product->>'sku')), nullif(p_product->>'barcode', ''),
      nullif(p_product->>'description', ''), nullif(p_product->>'category_id', '')::UUID, new_uom)
    RETURNING product_id INTO product_id_value;
    initial_reference := 'INIT-' || product_id_value::TEXT;
    IF new_location IS NOT NULL THEN
      IF NOT private.has_permission('inventory.count') THEN
        RAISE EXCEPTION 'Inventory count permission is required' USING ERRCODE = '42501';
      END IF;
      INSERT INTO public.inventory_events(product_id, location_id, uom_id, event_type, quantity_delta, notes,
        initials, reference_type, reference)
      VALUES (product_id_value, new_location, new_uom, 'INITIAL', desired_quantity,
        CASE WHEN desired_quantity = 0 THEN 'Zero-stock position on product creation' ELSE 'Initial stock on product creation' END,
        initials_value, 'initial', initial_reference);
    ELSE
      -- An unassigned product has no inventory position or stock movement.
      INSERT INTO public.audit_log (table_schema, table_name, operation, record_id, new_data, actor_id, changed_at)
      VALUES ('public', 'products', 'INSERT', product_id_value::TEXT,
        jsonb_build_object('event_type', 'product_creation_without_location', 'product_id', product_id_value,
          'product_name', trim(p_product->>'name'), 'sku', upper(trim(p_product->>'sku')),
          'initials', initials_value, 'reference_type', 'initial', 'reference', initial_reference),
        auth.uid(), clock_timestamp());
    END IF;
  ELSE
    SELECT * INTO existing FROM public.products WHERE product_id = p_product_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Product not found or access denied'; END IF;
    IF p_original_position IS NULL OR expected_quantity IS NULL OR old_uom IS NULL THEN RAISE EXCEPTION 'Original inventory position is required'; END IF;
    IF desired_status <> existing.lifecycle_status AND NOT private.has_permission('products.archive') THEN RAISE EXCEPTION 'products.archive permission is required'; END IF;
    IF old_location IS NOT NULL THEN
      SELECT quantity_on_hand INTO actual_quantity FROM public.inventory_levels
      WHERE product_id = p_product_id AND location_id = old_location AND uom_id = old_uom FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Original inventory position no longer exists; reload inventory'; END IF;
      IF new_location IS NULL THEN RAISE EXCEPTION 'A historical inventory position cannot be unassigned; choose a destination'; END IF;
    ELSE
      IF EXISTS (SELECT 1 FROM public.inventory_levels WHERE product_id = p_product_id) THEN RAISE EXCEPTION 'Inventory positions changed; reload inventory'; END IF;
      IF desired_quantity > 0 AND new_location IS NULL THEN RAISE EXCEPTION 'Select a location for stock'; END IF;
    END IF;
    SELECT uom_id INTO new_uom FROM public.units_of_measure
    WHERE uom_id = old_uom AND (upper(code) = upper(trim(p_product->>'unit')) OR lower(name) = lower(trim(p_product->>'unit')));
    unit_change := new_uom IS NULL;
    inventory_change := desired_quantity <> expected_quantity OR new_location IS DISTINCT FROM old_location OR unit_change;
    IF inventory_change AND actual_quantity <> expected_quantity THEN RAISE EXCEPTION 'Stock changed since this form was loaded; reload inventory'; END IF;
    IF (new_location IS NOT NULL AND (old_location IS NULL OR unit_change OR desired_quantity <> expected_quantity
        OR (new_location IS DISTINCT FROM old_location AND desired_quantity = 0)))
        AND NOT private.has_permission('inventory.count') THEN
      RAISE EXCEPTION 'Inventory count permission is required' USING ERRCODE = '42501';
    END IF;
    IF desired_quantity <> expected_quantity THEN
      initials_value := private.inventory_audit_text(p_initials, 'Initials', 12, true);
      reason_value := private.inventory_audit_text(p_reason, 'Reason', 1000, true);
    END IF;
    IF unit_change THEN
      IF actual_quantity <> 0 OR desired_quantity <> 0 THEN RAISE EXCEPTION 'Count the original position to zero before changing its unit; unit conversions cannot be inferred'; END IF;
      new_uom := private.resolve_phase1_uom(p_product->>'unit');
      IF old_location IS NULL THEN UPDATE public.products SET default_uom_id = new_uom WHERE product_id = p_product_id; END IF;
      INSERT INTO public.product_uoms(product_id, uom_id, conversion_to_default) VALUES (p_product_id, new_uom, NULL) ON CONFLICT DO NOTHING;
    END IF;
    IF inventory_change AND NOT existing.is_active THEN
      -- Existing archive guard enforces permission even for temporary reactivation.
      UPDATE public.products SET is_active = true WHERE product_id = p_product_id;
    END IF;
    IF old_location IS NULL OR unit_change THEN
      IF new_location IS NOT NULL THEN
        IF desired_quantity > 0 THEN
          INSERT INTO public.inventory_events(product_id, location_id, uom_id, event_type, counted_quantity, notes,
            initials, reference_type)
          VALUES (p_product_id, new_location, new_uom, 'COUNT', desired_quantity, reason_value, initials_value, 'adjustment');
        ELSE
          INSERT INTO public.inventory_events(product_id, location_id, uom_id, event_type, quantity_delta, notes)
          VALUES (p_product_id, new_location, new_uom, 'INITIAL', 0, 'Inventory position configured through product edit');
        END IF;
      END IF;
    ELSE
      IF desired_quantity <> expected_quantity THEN
        INSERT INTO public.inventory_events(product_id, location_id, uom_id, event_type, counted_quantity, notes,
          initials, reference_type)
        VALUES (p_product_id, old_location, old_uom, 'COUNT', desired_quantity, reason_value, initials_value, 'adjustment');
      END IF;
      IF new_location IS DISTINCT FROM old_location THEN
        IF desired_quantity > 0 THEN
          IF NOT private.has_permission('inventory.transfer') THEN
            RAISE EXCEPTION 'Inventory transfer permission is required' USING ERRCODE = '42501';
          END IF;
          PERFORM public.transfer_inventory(p_product_id, old_uom, old_location, new_location, desired_quantity, current_date, 'Location changed through product edit');
        ELSE
          INSERT INTO public.inventory_events(product_id, location_id, uom_id, event_type, quantity_delta, notes)
          VALUES (p_product_id, new_location, old_uom, 'INITIAL', 0, 'Zero-stock position configured through product edit');
        END IF;
      END IF;
    END IF;
  END IF;
  UPDATE public.products SET
    product_name = trim(p_product->>'name'), sku = upper(trim(p_product->>'sku')),
    barcode = nullif(p_product->>'barcode', ''), description = nullif(p_product->>'description', ''),
    category_id = nullif(p_product->>'category_id', '')::UUID,
    supplier_id = nullif(p_product->>'supplier_id', ''),
    cost = (p_product->>'cost')::NUMERIC, selling_price = (p_product->>'selling_price')::NUMERIC,
    image_url = nullif(p_product->>'image_url', ''), notes = nullif(p_product->>'notes', ''),
    reorder_level = (p_product->>'reorder_level')::INTEGER, reorder_quantity = (p_product->>'reorder_quantity')::INTEGER,
    lifecycle_status = desired_status
  WHERE product_id = product_id_value;
  RETURN private.finish_inventory_write(p_request_id,
    jsonb_build_object('product_id', product_id_value, 'location_id', new_location, 'uom_id', new_uom));
END;
$$;

REVOKE ALL ON FUNCTION private.reserve_inventory_write(UUID, TEXT, JSONB),
  private.finish_inventory_write(UUID, JSONB), private.inventory_audit_text(TEXT, TEXT, INTEGER, BOOLEAN),
  private.snapshot_inventory_event() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.save_product_with_inventory(JSONB, UUID, JSONB, TEXT, TEXT, UUID),
  public.record_inventory_movement(UUID, UUID, SMALLINT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, UUID),
  public.transfer_inventory(UUID, SMALLINT, UUID, UUID, NUMERIC, UUID, DATE, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_product_with_inventory(JSONB, UUID, JSONB, TEXT, TEXT, UUID),
  public.record_inventory_movement(UUID, UUID, SMALLINT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, UUID),
  public.transfer_inventory(UUID, SMALLINT, UUID, UUID, NUMERIC, UUID, DATE, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
