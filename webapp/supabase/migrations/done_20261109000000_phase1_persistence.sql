-- Additive support for existing form values. No notification/threshold engine.
BEGIN;
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS cost NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS selling_price NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS supplier_id TEXT,
  ADD COLUMN IF NOT EXISTS image_url TEXT,
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS reorder_level NUMERIC(12,3) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS reorder_quantity NUMERIC(12,3) NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS lifecycle_status TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_cost_nonnegative' AND conrelid = 'public.products'::regclass) THEN
    ALTER TABLE public.products ADD CONSTRAINT products_cost_nonnegative CHECK (cost >= 0 AND cost <> 'NaN'::NUMERIC);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_selling_price_nonnegative' AND conrelid = 'public.products'::regclass) THEN
    ALTER TABLE public.products ADD CONSTRAINT products_selling_price_nonnegative CHECK (selling_price >= 0 AND selling_price <> 'NaN'::NUMERIC);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_reorder_level_nonnegative' AND conrelid = 'public.products'::regclass) THEN
    ALTER TABLE public.products ADD CONSTRAINT products_reorder_level_nonnegative CHECK (reorder_level >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_reorder_quantity_positive' AND conrelid = 'public.products'::regclass) THEN
    ALTER TABLE public.products ADD CONSTRAINT products_reorder_quantity_positive CHECK (reorder_quantity >= 1);
  END IF;
END;
$$;
UPDATE public.products SET lifecycle_status = CASE WHEN is_active THEN 'active' ELSE 'archived' END;
ALTER TABLE public.products ALTER COLUMN lifecycle_status SET DEFAULT 'active', ALTER COLUMN lifecycle_status SET NOT NULL;
ALTER TABLE public.products ADD CONSTRAINT products_lifecycle_status_valid CHECK (lifecycle_status IN ('active', 'archived', 'discontinued'));
ALTER TABLE public.products ADD CONSTRAINT products_lifecycle_active_consistent CHECK (is_active = (lifecycle_status = 'active'));
ALTER TABLE public.locations ADD COLUMN IF NOT EXISTS address TEXT;

-- Preserve the existing is_active archive guard and permission. The lifecycle
-- field cannot be used to bypass it, including when an inactive row is inserted.
CREATE FUNCTION private.sync_phase1_product_status() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT NEW.is_active AND NEW.lifecycle_status = 'active' THEN NEW.lifecycle_status := 'archived'; END IF;
    NEW.is_active := NEW.lifecycle_status = 'active';
    IF NOT NEW.is_active AND NOT private.has_permission('products.archive') THEN
      RAISE EXCEPTION 'products.archive permission is required';
    END IF;
  ELSE
    IF NEW.lifecycle_status IS DISTINCT FROM OLD.lifecycle_status THEN
      IF NOT private.has_permission('products.archive') THEN RAISE EXCEPTION 'products.archive permission is required'; END IF;
      NEW.is_active := NEW.lifecycle_status = 'active';
    ELSIF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
      NEW.lifecycle_status := CASE WHEN NEW.is_active THEN 'active' ELSE 'archived' END;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER guard_phase1_product_status BEFORE INSERT OR UPDATE ON public.products
FOR EACH ROW EXECUTE FUNCTION private.sync_phase1_product_status();

-- Serialize event activity against product/location deactivation. Existing
-- apply_inventory_event still validates relationships and maintains balances.
CREATE FUNCTION private.lock_phase1_inventory_resources() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM public.products WHERE product_id = NEW.product_id FOR SHARE;
  PERFORM 1 FROM public.locations WHERE location_id = NEW.location_id FOR SHARE;
  RETURN NEW;
END;
$$;
CREATE TRIGGER a_lock_phase1_inventory_resources BEFORE INSERT ON public.inventory_events
FOR EACH ROW EXECUTE FUNCTION private.lock_phase1_inventory_resources();

CREATE FUNCTION private.guard_phase1_location_deactivation() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF OLD.is_active AND NOT NEW.is_active THEN
    IF EXISTS (SELECT 1 FROM public.inventory_levels WHERE location_id = OLD.location_id AND quantity_on_hand > 0) THEN
      RAISE EXCEPTION 'Transfer stock out before deactivating this location';
    END IF;
    IF EXISTS (SELECT 1 FROM public.locations WHERE parent_location_id = OLD.location_id AND is_active) THEN
      RAISE EXCEPTION 'Deactivate or reassign child locations first';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER guard_phase1_location_deactivation BEFORE UPDATE ON public.locations
FOR EACH ROW EXECUTE FUNCTION private.guard_phase1_location_deactivation();

-- A free-text unit already exists in the UI. Resolve its configured code/name,
-- or create the reference unit using existing products.write RLS, never an
-- invented conversion ratio between different units.
CREATE FUNCTION private.resolve_phase1_uom(p_unit TEXT) RETURNS SMALLINT
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE result_id SMALLINT; unit_code TEXT;
BEGIN
  IF p_unit IS NULL OR length(trim(p_unit)) = 0 THEN RAISE EXCEPTION 'Unit is required'; END IF;
  IF EXISTS (SELECT 1 FROM public.units_of_measure WHERE NOT is_active AND
      (upper(code) = upper(trim(p_unit)) OR lower(name) = lower(trim(p_unit)))) THEN
    RAISE EXCEPTION 'Selected unit is inactive';
  END IF;
  SELECT uom_id INTO result_id FROM public.units_of_measure
  WHERE upper(code) = upper(trim(p_unit)) OR lower(name) = lower(trim(p_unit))
  ORDER BY (upper(code) = upper(trim(p_unit))) DESC LIMIT 1;
  IF result_id IS NOT NULL THEN RETURN result_id; END IF;
  unit_code := upper(regexp_replace(trim(p_unit), '\s+', '_', 'g'));
  INSERT INTO public.units_of_measure(code, name) VALUES (unit_code, trim(p_unit))
  ON CONFLICT (code) DO NOTHING RETURNING uom_id INTO result_id;
  IF result_id IS NULL THEN SELECT uom_id INTO result_id FROM public.units_of_measure WHERE code = unit_code; END IF;
  RETURN result_id;
END;
$$;

-- One transaction for the complete existing form. SECURITY INVOKER means all
-- reads, updates, ledger events and nested RPCs retain the caller's grants/RLS.
CREATE FUNCTION public.save_product_with_inventory(
  p_product JSONB,
  p_product_id UUID DEFAULT NULL,
  p_original_position JSONB DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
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
BEGIN
  IF NOT private.has_permission('products.write') THEN RAISE EXCEPTION 'products.write permission is required'; END IF;
  IF desired_status IS NULL OR desired_status NOT IN ('active', 'archived', 'discontinued') THEN RAISE EXCEPTION 'Invalid product status'; END IF;
  IF desired_quantity IS NULL OR desired_quantity < 0 OR desired_quantity > 999999999.999 OR desired_quantity <> round(desired_quantity, 3) THEN
    RAISE EXCEPTION 'Quantity must be nonnegative with at most three decimal places';
  END IF;
  IF length(trim(coalesce(p_product->>'name', ''))) < 2 THEN RAISE EXCEPTION 'Product name is required'; END IF;
  IF (p_product->>'cost')::NUMERIC <> round((p_product->>'cost')::NUMERIC, 2)
     OR (p_product->>'selling_price')::NUMERIC <> round((p_product->>'selling_price')::NUMERIC, 2) THEN
    RAISE EXCEPTION 'Prices support at most two decimal places';
  END IF;
  IF p_product_id IS NULL THEN
    IF desired_status <> 'active' AND NOT private.has_permission('products.archive') THEN RAISE EXCEPTION 'products.archive permission is required'; END IF;
    IF desired_quantity > 0 AND new_location IS NULL THEN RAISE EXCEPTION 'Select a location for initial stock'; END IF;
    new_uom := private.resolve_phase1_uom(p_product->>'unit');
    INSERT INTO public.products(product_name, sku, barcode, description, category_id, default_uom_id)
    VALUES (trim(p_product->>'name'), upper(trim(p_product->>'sku')), nullif(p_product->>'barcode', ''),
      nullif(p_product->>'description', ''), nullif(p_product->>'category_id', '')::UUID, new_uom)
    RETURNING product_id INTO product_id_value;
    IF new_location IS NOT NULL THEN
      INSERT INTO public.inventory_events(product_id, location_id, uom_id, event_type, quantity_delta, notes)
      VALUES (product_id_value, new_location, new_uom, 'INITIAL', desired_quantity, 'Initial stock on product creation');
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
        INSERT INTO public.inventory_events(product_id, location_id, uom_id, event_type, quantity_delta, notes)
        VALUES (p_product_id, new_location, new_uom, 'INITIAL', desired_quantity, 'Inventory position configured through product edit');
      END IF;
    ELSE
      IF desired_quantity <> expected_quantity THEN
        PERFORM public.record_inventory_count(p_product_id, old_location, old_uom, desired_quantity, current_date, 'Physical count through product edit');
      END IF;
      IF new_location IS DISTINCT FROM old_location THEN
        IF desired_quantity > 0 THEN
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
    reorder_level = (p_product->>'reorder_level')::NUMERIC, reorder_quantity = (p_product->>'reorder_quantity')::NUMERIC,
    lifecycle_status = desired_status
  WHERE product_id = product_id_value;
  RETURN jsonb_build_object('product_id', product_id_value, 'location_id', new_location, 'uom_id', new_uom);
END;
$$;

REVOKE ALL ON FUNCTION public.save_product_with_inventory(JSONB, UUID, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_product_with_inventory(JSONB, UUID, JSONB) TO authenticated;
REVOKE ALL ON FUNCTION private.resolve_phase1_uom(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.resolve_phase1_uom(TEXT) TO authenticated;
REVOKE ALL ON FUNCTION private.sync_phase1_product_status(), private.lock_phase1_inventory_resources(), private.guard_phase1_location_deactivation() FROM PUBLIC, anon;
-- The existing invoker view is deliberately unchanged; the client joins the
-- separately RLS-protected catalogue metadata onto its inventory positions.
NOTIFY pgrst, 'reload schema';
COMMIT;
