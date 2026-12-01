BEGIN;

ALTER TABLE public.inventory_events
    ADD CONSTRAINT inventory_events_recorded_by_initials_valid
    CHECK (
        source NOT IN ('manual_ui', 'import', 'integration')
        OR coalesce(char_length(recorded_by_initials), 0) BETWEEN 1 AND 12
    ) NOT VALID;

CREATE FUNCTION private.inventory_actor_initials()
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_display_name TEXT;
    v_name_parts TEXT[];
BEGIN
    SELECT display_name INTO v_display_name
    FROM public.app_users
    WHERE user_id = (SELECT auth.uid());
    IF NOT FOUND THEN RETURN NULL; END IF;

    v_name_parts := regexp_split_to_array(btrim(v_display_name), '[[:space:]]+');
    RETURN NULLIF(
        upper(
            left(v_name_parts[1], 1)
            || CASE
                WHEN array_length(v_name_parts, 1) > 1
                    THEN left(v_name_parts[array_length(v_name_parts, 1)], 1)
                ELSE ''
            END
        ),
        ''
    );
END;
$$;

CREATE OR REPLACE FUNCTION private.stamp_inventory_event_source()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_original public.inventory_events%ROWTYPE;
BEGIN
    IF (SELECT auth.uid()) IS NOT NULL THEN
        NEW.source := CASE
            WHEN NEW.source IN ('import', 'integration') THEN NEW.source
            ELSE 'manual_ui'
        END;
        NEW.recorded_by := (SELECT auth.uid());
        NEW.recorded_by_initials := private.inventory_actor_initials();
    ELSIF NEW.source IN ('manual_ui', 'import', 'integration') THEN
        NEW.source := 'system';
        NEW.recorded_by_initials := NULL;
    END IF;

    NEW.initials := NEW.recorded_by_initials;

    SELECT product_name
    INTO NEW.product_name_snapshot
    FROM public.products
    WHERE product_id = NEW.product_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Product name is unavailable for this ledger event';
    END IF;

    NEW.counted_by_name := NULLIF(btrim(NEW.counted_by_name), '');
    IF NEW.event_type = 'INITIAL' THEN
        NEW.reason_code := 'initial_stock';
        IF NEW.quantity_delta > 0 AND NULLIF(btrim(NEW.reference), '') IS NULL THEN
            RAISE EXCEPTION 'Opening stock requires a PO or reference number';
        END IF;
        IF NEW.quantity_delta > 0 AND length(btrim(NEW.reference)) > 120 THEN
            RAISE EXCEPTION 'Opening stock PO/reference numbers must be 120 characters or fewer';
        END IF;
    ELSIF NEW.event_type IN ('TRANSFER_IN', 'TRANSFER_OUT') THEN
        NEW.reason_code := 'transfer';
    END IF;

    IF NULLIF(btrim(NEW.notes), '') IS NULL THEN
        RAISE EXCEPTION 'A reason is required for every inventory change';
    END IF;
    IF length(btrim(NEW.notes)) > 500 THEN
        RAISE EXCEPTION 'Inventory reasons must be 500 characters or fewer';
    END IF;

    IF NEW.reason_code = 'correction' THEN
        IF NEW.event_type <> 'COUNT' OR NEW.reverses_event_id IS NULL THEN
            RAISE EXCEPTION 'A correction must be a physical count linked to the original event';
        END IF;

        SELECT * INTO v_original
        FROM public.inventory_events
        WHERE event_id = NEW.reverses_event_id
        FOR SHARE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Original ledger event not found'; END IF;
        IF v_original.product_id <> NEW.product_id
           OR v_original.location_id <> NEW.location_id
           OR v_original.uom_id <> NEW.uom_id THEN
            RAISE EXCEPTION 'Original event must be for the same product, location, and unit';
        END IF;
        IF v_original.transfer_group_id IS NOT NULL THEN
            RAISE EXCEPTION 'Transfer events must be corrected with a paired reverse transfer';
        END IF;
    ELSIF NEW.reverses_event_id IS NOT NULL THEN
        RAISE EXCEPTION 'Only correction entries can link to an earlier event';
    END IF;

    RETURN NEW;
END;
$$;

DROP FUNCTION IF EXISTS public.record_inventory_movement(
    UUID, UUID, SMALLINT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, UUID
);
DROP FUNCTION IF EXISTS public.record_inventory_movement(
    UUID, UUID, SMALLINT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, UUID, DATE
);

CREATE FUNCTION public.record_inventory_movement(
    p_product_id UUID,
    p_location_id UUID,
    p_uom_id SMALLINT,
    p_movement_type TEXT,
    p_quantity NUMERIC,
    p_reason TEXT,
    p_reason_code TEXT,
    p_reference TEXT,
    p_reference_type TEXT,
    p_initials TEXT,
    p_counted_by_name TEXT,
    p_reverses_event_id UUID,
    p_inventory_date DATE,
    p_request_id UUID,
    p_source TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_event_type TEXT;
    v_permission TEXT;
    v_reason TEXT;
    v_reference TEXT;
    v_reference_type TEXT;
    v_source TEXT;
    v_event_id UUID;
    v_prior JSONB;
    v_original public.inventory_events%ROWTYPE;
BEGIN
    CASE p_movement_type
        WHEN 'adjustment' THEN v_event_type := 'COUNT'; v_permission := 'inventory.count';
        WHEN 'stock_in', 'return' THEN v_event_type := 'RECEIVE'; v_permission := 'inventory.receive';
        WHEN 'stock_out', 'damaged', 'lost' THEN v_event_type := 'ISSUE'; v_permission := 'inventory.issue';
        ELSE RAISE EXCEPTION 'Unsupported manual inventory movement type' USING ERRCODE = '22023';
    END CASE;
    IF NOT private.has_permission(v_permission) THEN
        RAISE EXCEPTION 'Inventory movement permission is required' USING ERRCODE = '42501';
    END IF;
    IF p_quantity IS NULL OR p_quantity < 0 OR p_quantity > 999999999.999
       OR p_quantity <> round(p_quantity, 3)
       OR (p_quantity = 0 AND v_event_type <> 'COUNT') THEN
        RAISE EXCEPTION 'Invalid inventory quantity' USING ERRCODE = '22023';
    END IF;

    v_reason := private.inventory_audit_text(p_reason, 'Reason', 500, true);
    v_reference := private.inventory_audit_text(
        p_reference, 'Reference', 120, p_reference_type = 'purchase_order'
    );
    v_source := coalesce(p_source, 'manual_ui');
    IF v_source NOT IN ('manual_ui', 'import', 'integration') THEN
        RAISE EXCEPTION 'Invalid inventory event source' USING ERRCODE = '22023';
    END IF;
    IF p_reason_code NOT IN (
        'physical_count', 'receiving', 'issue', 'damage', 'loss',
        'return', 'correction', 'other'
    ) THEN
        RAISE EXCEPTION 'Invalid reason code for a manual stock movement' USING ERRCODE = '22023';
    END IF;
    IF (v_event_type = 'COUNT' AND p_reason_code NOT IN ('physical_count', 'correction', 'other'))
       OR (v_event_type = 'RECEIVE' AND p_reason_code NOT IN ('receiving', 'return', 'other'))
       OR (v_event_type = 'ISSUE' AND p_reason_code NOT IN ('issue', 'damage', 'loss', 'other')) THEN
        RAISE EXCEPTION 'Reason code does not match the movement type' USING ERRCODE = '22023';
    END IF;
    IF (p_reference_type IS NOT NULL AND p_reference_type NOT IN ('purchase_order', 'adjustment', 'other'))
       OR (p_reference_type = 'purchase_order' AND p_movement_type <> 'stock_in')
       OR (p_reference_type = 'adjustment' AND v_event_type <> 'COUNT') THEN
        RAISE EXCEPTION 'Invalid reference for this movement' USING ERRCODE = '22023';
    END IF;
    IF p_reason_code = 'correction' THEN
        IF v_event_type <> 'COUNT' OR p_reverses_event_id IS NULL THEN
            RAISE EXCEPTION 'A correction must be a physical count linked to the original event' USING ERRCODE = '22023';
        END IF;
        SELECT * INTO v_original
        FROM public.inventory_events
        WHERE event_id = p_reverses_event_id
        FOR SHARE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Original ledger event not found' USING ERRCODE = '22023'; END IF;
        IF v_original.product_id <> p_product_id
           OR v_original.location_id <> p_location_id
           OR v_original.uom_id <> p_uom_id
           OR v_original.transfer_group_id IS NOT NULL THEN
            RAISE EXCEPTION 'Original event must be for the same product, location, and unit and cannot be a transfer' USING ERRCODE = '22023';
        END IF;
        IF EXISTS (
            SELECT 1 FROM public.inventory_events
            WHERE reverses_event_id = p_reverses_event_id
        ) THEN
            RAISE EXCEPTION 'This ledger event already has a correction' USING ERRCODE = '22023';
        END IF;
    ELSIF p_reverses_event_id IS NOT NULL THEN
        RAISE EXCEPTION 'Only correction entries can link to an earlier event' USING ERRCODE = '22023';
    END IF;
    IF p_counted_by_name IS NOT NULL
       AND (v_event_type <> 'COUNT' OR length(btrim(p_counted_by_name)) > 200) THEN
        RAISE EXCEPTION 'Counted-by name is valid only for counts and must be 200 characters or fewer' USING ERRCODE = '22023';
    END IF;

    v_reference_type := CASE
        WHEN v_event_type = 'COUNT' THEN 'adjustment'
        WHEN v_reference IS NOT NULL THEN coalesce(p_reference_type, 'other')
        ELSE NULL
    END;
    v_prior := private.reserve_inventory_write(p_request_id, 'movement',
        jsonb_build_array(
            p_product_id, p_location_id, p_uom_id, p_movement_type, p_quantity,
            v_reason, p_reason_code, v_reference, v_reference_type,
            p_counted_by_name, p_reverses_event_id, p_inventory_date, v_source
        ));
    IF v_prior IS NOT NULL THEN RETURN (v_prior #>> '{}')::UUID; END IF;

    INSERT INTO public.inventory_events (
        product_id, location_id, uom_id, event_type, quantity_delta, counted_quantity,
        inventory_date, reference, reference_type, notes, reason_code, counted_by_name,
        reverses_event_id, initials, source
    )
    VALUES (
        p_product_id, p_location_id, p_uom_id, v_event_type,
        CASE
            WHEN v_event_type = 'RECEIVE' THEN p_quantity
            WHEN v_event_type = 'ISSUE' THEN -p_quantity
            ELSE 0
        END,
        CASE WHEN v_event_type = 'COUNT' THEN p_quantity END,
        coalesce(p_inventory_date, current_date), v_reference, v_reference_type, v_reason,
        p_reason_code, nullif(btrim(p_counted_by_name), ''), p_reverses_event_id,
        p_initials, v_source
    )
    RETURNING event_id INTO v_event_id;

    PERFORM private.finish_inventory_write(p_request_id, to_jsonb(v_event_id));
    RETURN v_event_id;
END;
$$;

DROP FUNCTION IF EXISTS public.save_product_with_inventory(JSONB, UUID, JSONB);
DROP FUNCTION IF EXISTS public.save_product_with_inventory(JSONB, UUID, JSONB, TEXT, TEXT, UUID);

CREATE FUNCTION public.save_product_with_inventory(
    p_product JSONB,
    p_product_id UUID,
    p_original_position JSONB,
    p_initials TEXT,
    p_reason TEXT,
    p_request_id UUID,
    p_source TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_product_id UUID := p_product_id;
    v_new_location UUID := nullif(p_product->>'location_id', '')::UUID;
    v_old_location UUID := nullif(p_original_position->>'location_id', '')::UUID;
    v_old_uom SMALLINT := (p_original_position->>'uom_id')::SMALLINT;
    v_new_uom SMALLINT;
    v_desired_quantity NUMERIC := (p_product->>'quantity')::NUMERIC;
    v_expected_quantity NUMERIC := (p_original_position->>'quantity')::NUMERIC;
    v_actual_quantity NUMERIC := 0;
    v_status TEXT := p_product->>'status';
    v_existing public.products%ROWTYPE;
    v_inventory_change BOOLEAN := false;
    v_unit_change BOOLEAN := false;
    v_initials TEXT;
    v_reason TEXT;
    v_initial_reference TEXT;
    v_source TEXT := coalesce(p_source, 'manual_ui');
    v_prior JSONB;
BEGIN
    IF NOT private.has_permission('products.write') THEN
        RAISE EXCEPTION 'products.write permission is required' USING ERRCODE = '42501';
    END IF;
    IF v_status IS NULL OR v_status NOT IN ('active', 'archived', 'discontinued') THEN
        RAISE EXCEPTION 'Invalid product status' USING ERRCODE = '22023';
    END IF;
    IF v_desired_quantity IS NULL OR v_desired_quantity < 0 OR v_desired_quantity > 999999999.999
       OR v_desired_quantity <> round(v_desired_quantity, 3) THEN
        RAISE EXCEPTION 'Quantity must be nonnegative with at most three decimal places' USING ERRCODE = '22023';
    END IF;
    IF length(trim(coalesce(p_product->>'name', ''))) < 2 THEN
        RAISE EXCEPTION 'Product name is required' USING ERRCODE = '22023';
    END IF;
    IF (p_product->>'cost')::NUMERIC <> round((p_product->>'cost')::NUMERIC, 2)
       OR (p_product->>'selling_price')::NUMERIC <> round((p_product->>'selling_price')::NUMERIC, 2) THEN
        RAISE EXCEPTION 'Prices support at most two decimal places' USING ERRCODE = '22023';
    END IF;
    IF v_source NOT IN ('manual_ui', 'import', 'integration') THEN
        RAISE EXCEPTION 'Invalid inventory event source' USING ERRCODE = '22023';
    END IF;

    v_initials := private.inventory_audit_text(
        private.inventory_actor_initials(), 'Initials', 12, p_product_id IS NULL
    );
    v_reason := private.inventory_audit_text(
        coalesce(p_reason, p_product->>'inventory_change_reason'), 'Reason', 500, false
    );
    v_initial_reference := private.inventory_audit_text(
        p_product->>'initial_stock_reference', 'Opening stock reference', 120,
        v_desired_quantity > 0 AND (p_product_id IS NULL OR v_old_location IS NULL)
    );
    v_prior := private.reserve_inventory_write(
        p_request_id, 'product',
        jsonb_build_array(p_product, p_product_id, p_original_position, v_initials, v_reason, v_source)
    );
    IF v_prior IS NOT NULL THEN RETURN v_prior; END IF;

    IF p_product_id IS NULL THEN
        IF v_status <> 'active' AND NOT private.has_permission('products.archive') THEN
            RAISE EXCEPTION 'products.archive permission is required' USING ERRCODE = '42501';
        END IF;
        IF v_desired_quantity > 0 AND v_new_location IS NULL THEN
            RAISE EXCEPTION 'Select a location for initial stock' USING ERRCODE = '22023';
        END IF;
        IF v_desired_quantity > 0 THEN
            v_reason := private.inventory_audit_text(
                coalesce(p_reason, p_product->>'inventory_change_reason'), 'Reason', 500, true
            );
        END IF;

        v_new_uom := private.resolve_phase1_uom(p_product->>'unit');
        INSERT INTO public.products(product_name, sku, barcode, description, category_id, default_uom_id)
        VALUES (
            trim(p_product->>'name'), upper(trim(p_product->>'sku')),
            nullif(p_product->>'barcode', ''), nullif(p_product->>'description', ''),
            nullif(p_product->>'category_id', '')::UUID, v_new_uom
        )
        RETURNING product_id INTO v_product_id;

        IF v_new_location IS NOT NULL THEN
            IF NOT private.has_permission('inventory.count') THEN
                RAISE EXCEPTION 'Inventory count permission is required' USING ERRCODE = '42501';
            END IF;
            INSERT INTO public.inventory_events (
                product_id, location_id, uom_id, event_type, quantity_delta, notes,
                initials, reference_type, reference, source
            )
            VALUES (
                v_product_id, v_new_location, v_new_uom, 'INITIAL', v_desired_quantity,
                CASE WHEN v_desired_quantity > 0 THEN v_reason ELSE 'Zero-stock position on product creation' END,
                v_initials, CASE WHEN v_desired_quantity > 0 THEN 'initial' END,
                v_initial_reference, v_source
            );
        ELSE
            INSERT INTO public.audit_log (
                table_schema, table_name, operation, record_id, new_data, actor_id, changed_at
            )
            VALUES (
                'public', 'products', 'INSERT', v_product_id::TEXT,
                jsonb_build_object(
                    'event_type', 'product_creation_without_location',
                    'product_id', v_product_id,
                    'product_name', trim(p_product->>'name'),
                    'sku', upper(trim(p_product->>'sku')),
                    'initials', v_initials,
                    'reference_type', 'initial',
                    'reference', v_initial_reference
                ),
                auth.uid(), clock_timestamp()
            );
        END IF;
    ELSE
        SELECT * INTO v_existing
        FROM public.products
        WHERE product_id = p_product_id
        FOR UPDATE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Product not found or access denied' USING ERRCODE = '42501'; END IF;
        IF p_original_position IS NULL OR v_expected_quantity IS NULL OR v_old_uom IS NULL THEN
            RAISE EXCEPTION 'Original inventory position is required' USING ERRCODE = '22023';
        END IF;
        IF v_status <> v_existing.lifecycle_status
           AND NOT private.has_permission('products.archive') THEN
            RAISE EXCEPTION 'products.archive permission is required' USING ERRCODE = '42501';
        END IF;
        IF v_old_location IS NOT NULL THEN
            SELECT quantity_on_hand INTO v_actual_quantity
            FROM public.inventory_levels
            WHERE product_id = p_product_id AND location_id = v_old_location AND uom_id = v_old_uom
            FOR UPDATE;
            IF NOT FOUND THEN RAISE EXCEPTION 'Original inventory position no longer exists; reload inventory' USING ERRCODE = '40001'; END IF;
            IF v_new_location IS NULL THEN
                RAISE EXCEPTION 'A historical inventory position cannot be unassigned; choose a destination' USING ERRCODE = '22023';
            END IF;
        ELSE
            IF EXISTS (SELECT 1 FROM public.inventory_levels WHERE product_id = p_product_id) THEN
                RAISE EXCEPTION 'Inventory positions changed; reload inventory' USING ERRCODE = '40001';
            END IF;
            IF v_desired_quantity > 0 AND v_new_location IS NULL THEN
                RAISE EXCEPTION 'Select a location for stock' USING ERRCODE = '22023';
            END IF;
        END IF;
        SELECT uom_id INTO v_new_uom
        FROM public.units_of_measure
        WHERE uom_id = v_old_uom
          AND (upper(code) = upper(trim(p_product->>'unit')) OR lower(name) = lower(trim(p_product->>'unit')));
        v_unit_change := v_new_uom IS NULL;
        v_inventory_change := v_desired_quantity <> v_expected_quantity
            OR v_new_location IS DISTINCT FROM v_old_location OR v_unit_change;
        IF v_inventory_change AND v_actual_quantity <> v_expected_quantity THEN
            RAISE EXCEPTION 'Stock changed since this form was loaded; reload inventory' USING ERRCODE = '40001';
        END IF;
        IF (v_old_location IS NULL OR v_unit_change OR v_desired_quantity <> v_expected_quantity
            OR (v_new_location IS DISTINCT FROM v_old_location AND v_desired_quantity = 0))
           AND NOT private.has_permission('inventory.count') THEN
            RAISE EXCEPTION 'Inventory count permission is required' USING ERRCODE = '42501';
        END IF;
        IF v_inventory_change THEN
            v_initials := private.inventory_audit_text(p_initials, 'Initials', 12, true);
            v_reason := private.inventory_audit_text(
                coalesce(p_reason, p_product->>'inventory_change_reason'), 'Reason', 500, true
            );
        END IF;
        IF v_unit_change THEN
            IF v_actual_quantity <> 0 OR v_desired_quantity <> 0 THEN
                RAISE EXCEPTION 'Count the original position to zero before changing its unit; unit conversions cannot be inferred' USING ERRCODE = '22023';
            END IF;
            v_new_uom := private.resolve_phase1_uom(p_product->>'unit');
            IF v_old_location IS NULL THEN
                UPDATE public.products SET default_uom_id = v_new_uom WHERE product_id = p_product_id;
            END IF;
            INSERT INTO public.product_uoms(product_id, uom_id, conversion_to_default)
            VALUES (p_product_id, v_new_uom, NULL)
            ON CONFLICT DO NOTHING;
        END IF;
        IF v_inventory_change AND NOT v_existing.is_active THEN
            UPDATE public.products SET is_active = true WHERE product_id = p_product_id;
        END IF;

        IF v_old_location IS NULL OR v_unit_change THEN
            IF v_new_location IS NOT NULL THEN
                IF v_old_location IS NULL AND v_desired_quantity > 0 THEN
                    INSERT INTO public.inventory_events (
                        product_id, location_id, uom_id, event_type, quantity_delta, notes,
                        initials, reference_type, reference, source
                    )
                    VALUES (
                        p_product_id, v_new_location, v_new_uom, 'INITIAL', v_desired_quantity, v_reason,
                        v_initials, 'initial', v_initial_reference, v_source
                    );
                ELSIF v_desired_quantity > 0 THEN
                    INSERT INTO public.inventory_events (
                        product_id, location_id, uom_id, event_type, counted_quantity, notes,
                        initials, reference_type, reference, reason_code, source
                    )
                    VALUES (
                        p_product_id, v_new_location, v_new_uom, 'COUNT', v_desired_quantity, v_reason,
                        v_initials, 'adjustment', v_initial_reference, 'physical_count', v_source
                    );
                ELSE
                    INSERT INTO public.inventory_events (
                        product_id, location_id, uom_id, event_type, quantity_delta, notes, source
                    )
                    VALUES (
                        p_product_id, v_new_location, v_new_uom, 'INITIAL', 0,
                        'Inventory position configured through product edit', v_source
                    );
                END IF;
            END IF;
        ELSE
            IF v_desired_quantity <> v_expected_quantity THEN
                INSERT INTO public.inventory_events (
                    product_id, location_id, uom_id, event_type, counted_quantity, notes,
                    initials, reference_type, reason_code, source
                )
                VALUES (
                    p_product_id, v_old_location, v_old_uom, 'COUNT', v_desired_quantity, v_reason,
                    v_initials, 'adjustment', 'physical_count', v_source
                );
            END IF;
            IF v_new_location IS DISTINCT FROM v_old_location THEN
                IF v_desired_quantity > 0 THEN
                    IF NOT private.has_permission('inventory.transfer') THEN
                        RAISE EXCEPTION 'Inventory transfer permission is required' USING ERRCODE = '42501';
                    END IF;
                    PERFORM public.transfer_inventory(
                        p_product_id, v_old_uom, v_old_location, v_new_location,
                        v_desired_quantity, current_date, v_reason
                    );
                ELSE
                    INSERT INTO public.inventory_events (
                        product_id, location_id, uom_id, event_type, quantity_delta, notes, source
                    )
                    VALUES (
                        p_product_id, v_new_location, v_old_uom, 'INITIAL', 0,
                        'Zero-stock position configured through product edit', v_source
                    );
                END IF;
            END IF;
        END IF;
    END IF;

    UPDATE public.products SET
        product_name = trim(p_product->>'name'),
        sku = upper(trim(p_product->>'sku')),
        barcode = nullif(p_product->>'barcode', ''),
        description = nullif(p_product->>'description', ''),
        category_id = nullif(p_product->>'category_id', '')::UUID,
        supplier_id = nullif(p_product->>'supplier_id', ''),
        cost = (p_product->>'cost')::NUMERIC,
        selling_price = (p_product->>'selling_price')::NUMERIC,
        image_url = nullif(p_product->>'image_url', ''),
        notes = nullif(p_product->>'notes', ''),
        reorder_level = (p_product->>'reorder_level')::INTEGER,
        reorder_quantity = (p_product->>'reorder_quantity')::INTEGER,
        lifecycle_status = v_status
    WHERE product_id = v_product_id;

    RETURN private.finish_inventory_write(
        p_request_id,
        jsonb_build_object('product_id', v_product_id, 'location_id', v_new_location, 'uom_id', v_new_uom)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.record_inventory_movement(
    UUID, UUID, SMALLINT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT,
    TEXT, UUID, DATE, UUID, TEXT
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.save_product_with_inventory(
    JSONB, UUID, JSONB, TEXT, TEXT, UUID, TEXT
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.inventory_actor_initials() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_inventory_movement(
    UUID, UUID, SMALLINT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT,
    TEXT, UUID, DATE, UUID, TEXT
) TO authenticated;
GRANT EXECUTE ON FUNCTION private.inventory_actor_initials() TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_product_with_inventory(
    JSONB, UUID, JSONB, TEXT, TEXT, UUID, TEXT
) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
