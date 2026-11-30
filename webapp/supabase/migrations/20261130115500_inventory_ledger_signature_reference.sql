BEGIN;

-- Keep prior immutable events untouched; readers use the current catalogue as fallback.
ALTER TABLE public.inventory_events
    ADD COLUMN IF NOT EXISTS product_name_snapshot TEXT,
    ADD COLUMN IF NOT EXISTS recorded_by_initials TEXT;

CREATE OR REPLACE FUNCTION private.stamp_inventory_event_source()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_name_parts TEXT[];
    v_original public.inventory_events%ROWTYPE;
BEGIN
    IF (SELECT auth.uid()) IS NOT NULL THEN
        NEW.source := 'manual_ui';
        NEW.recorded_by := (SELECT auth.uid());
        NEW.recorded_by_initials := NULL;

        SELECT regexp_split_to_array(btrim(display_name), '[[:space:]]+')
        INTO v_name_parts
        FROM public.app_users
        WHERE user_id = (SELECT auth.uid());

        IF FOUND THEN
            NEW.recorded_by_initials := NULLIF(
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
        END IF;
    ELSIF NEW.source = 'manual_ui' THEN
        NEW.source := 'system';
        NEW.recorded_by_initials := NULL;
    END IF;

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
        IF NEW.quantity_delta > 0 AND length(btrim(NEW.reference)) > 150 THEN
            RAISE EXCEPTION 'Opening stock PO/reference numbers must be 150 characters or fewer';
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

CREATE OR REPLACE FUNCTION public.record_inventory_count(
    p_product_id UUID,
    p_location_id UUID,
    p_uom_id SMALLINT,
    p_counted_quantity NUMERIC,
    p_inventory_date DATE DEFAULT current_date,
    p_notes TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    new_event_id UUID;
BEGIN
    IF NULLIF(btrim(p_notes), '') IS NULL THEN
        RAISE EXCEPTION 'A reason is required for every inventory change';
    END IF;

    INSERT INTO public.inventory_events (
        product_id,
        location_id,
        uom_id,
        event_type,
        counted_quantity,
        inventory_date,
        notes,
        reason_code
    )
    VALUES (
        p_product_id,
        p_location_id,
        p_uom_id,
        'COUNT',
        p_counted_quantity,
        p_inventory_date,
        btrim(p_notes),
        'physical_count'
    )
    RETURNING event_id INTO new_event_id;

    RETURN new_event_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.transfer_inventory(
    p_product_id UUID,
    p_uom_id SMALLINT,
    p_from_location_id UUID,
    p_to_location_id UUID,
    p_quantity NUMERIC,
    p_inventory_date DATE DEFAULT current_date,
    p_notes TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    new_transfer_group UUID := gen_random_uuid();
BEGIN
    IF p_quantity IS NULL OR p_quantity <= 0 THEN
        RAISE EXCEPTION 'Transfer quantity must be greater than zero';
    END IF;

    IF p_from_location_id = p_to_location_id THEN
        RAISE EXCEPTION 'Source and destination locations must be different';
    END IF;

    IF NULLIF(btrim(p_notes), '') IS NULL THEN
        RAISE EXCEPTION 'A reason is required for every inventory change';
    END IF;

    INSERT INTO public.inventory_events (
        product_id,
        location_id,
        uom_id,
        event_type,
        quantity_delta,
        inventory_date,
        transfer_group_id,
        notes
    )
    VALUES (
        p_product_id,
        p_from_location_id,
        p_uom_id,
        'TRANSFER_OUT',
        -p_quantity,
        p_inventory_date,
        new_transfer_group,
        btrim(p_notes)
    );

    INSERT INTO public.inventory_events (
        product_id,
        location_id,
        uom_id,
        event_type,
        quantity_delta,
        inventory_date,
        transfer_group_id,
        notes
    )
    VALUES (
        p_product_id,
        p_to_location_id,
        p_uom_id,
        'TRANSFER_IN',
        p_quantity,
        p_inventory_date,
        new_transfer_group,
        btrim(p_notes)
    );

    RETURN new_transfer_group;
END;
$$;

CREATE OR REPLACE FUNCTION public.save_product_with_inventory(
    p_product JSONB,
    p_product_id UUID DEFAULT NULL,
    p_original_position JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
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
    inventory_reason TEXT := NULLIF(btrim(p_product->>'inventory_change_reason'), '');
    initial_reference TEXT := NULLIF(btrim(p_product->>'initial_stock_reference'), '');
    existing public.products%ROWTYPE;
    inventory_change BOOLEAN := false;
    unit_change BOOLEAN := false;
BEGIN
    IF NOT private.has_permission('products.write') THEN
        RAISE EXCEPTION 'products.write permission is required';
    END IF;
    IF desired_status IS NULL OR desired_status NOT IN ('active', 'archived', 'discontinued') THEN
        RAISE EXCEPTION 'Invalid product status';
    END IF;
    IF desired_quantity IS NULL OR desired_quantity < 0 OR desired_quantity > 999999999.999
       OR desired_quantity <> round(desired_quantity, 3) THEN
        RAISE EXCEPTION 'Quantity must be nonnegative with at most three decimal places';
    END IF;
    IF length(trim(coalesce(p_product->>'name', ''))) < 2 THEN
        RAISE EXCEPTION 'Product name is required';
    END IF;
    IF (p_product->>'cost')::NUMERIC <> round((p_product->>'cost')::NUMERIC, 2)
       OR (p_product->>'selling_price')::NUMERIC <> round((p_product->>'selling_price')::NUMERIC, 2) THEN
        RAISE EXCEPTION 'Prices support at most two decimal places';
    END IF;

    IF p_product_id IS NULL THEN
        IF desired_status <> 'active' AND NOT private.has_permission('products.archive') THEN
            RAISE EXCEPTION 'products.archive permission is required';
        END IF;
        IF desired_quantity > 0 AND new_location IS NULL THEN
            RAISE EXCEPTION 'Select a location for initial stock';
        END IF;
        IF desired_quantity > 0 AND initial_reference IS NULL THEN
            RAISE EXCEPTION 'Opening stock requires a PO or reference number';
        END IF;
        IF desired_quantity > 0 AND inventory_reason IS NULL THEN
            RAISE EXCEPTION 'A reason is required for opening stock';
        END IF;

        new_uom := private.resolve_phase1_uom(p_product->>'unit');
        INSERT INTO public.products(product_name, sku, barcode, description, category_id, default_uom_id)
        VALUES (
            trim(p_product->>'name'),
            upper(trim(p_product->>'sku')),
            nullif(p_product->>'barcode', ''),
            nullif(p_product->>'description', ''),
            nullif(p_product->>'category_id', '')::UUID,
            new_uom
        )
        RETURNING product_id INTO product_id_value;

        IF new_location IS NOT NULL THEN
            INSERT INTO public.inventory_events (
                product_id,
                location_id,
                uom_id,
                event_type,
                quantity_delta,
                reference,
                notes
            )
            VALUES (
                product_id_value,
                new_location,
                new_uom,
                'INITIAL',
                desired_quantity,
                initial_reference,
                COALESCE(inventory_reason, 'Product created with no opening stock')
            );
        END IF;
    ELSE
        SELECT * INTO existing
        FROM public.products
        WHERE product_id = p_product_id
        FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Product not found or access denied';
        END IF;
        IF p_original_position IS NULL OR expected_quantity IS NULL OR old_uom IS NULL THEN
            RAISE EXCEPTION 'Original inventory position is required';
        END IF;
        IF desired_status <> existing.lifecycle_status AND NOT private.has_permission('products.archive') THEN
            RAISE EXCEPTION 'products.archive permission is required';
        END IF;

        IF old_location IS NOT NULL THEN
            SELECT quantity_on_hand INTO actual_quantity
            FROM public.inventory_levels
            WHERE product_id = p_product_id
              AND location_id = old_location
              AND uom_id = old_uom
            FOR UPDATE;
            IF NOT FOUND THEN
                RAISE EXCEPTION 'Original inventory position no longer exists; reload inventory';
            END IF;
            IF new_location IS NULL THEN
                RAISE EXCEPTION 'A historical inventory position cannot be unassigned; choose a destination';
            END IF;
        ELSE
            IF EXISTS (
                SELECT 1
                FROM public.inventory_levels
                WHERE product_id = p_product_id
            ) THEN
                RAISE EXCEPTION 'Inventory positions changed; reload inventory';
            END IF;
            IF desired_quantity > 0 AND new_location IS NULL THEN
                RAISE EXCEPTION 'Select a location for stock';
            END IF;
        END IF;

        SELECT uom_id INTO new_uom
        FROM public.units_of_measure
        WHERE uom_id = old_uom
          AND (upper(code) = upper(trim(p_product->>'unit')) OR lower(name) = lower(trim(p_product->>'unit')));
        unit_change := new_uom IS NULL;
        inventory_change := desired_quantity <> expected_quantity
            OR new_location IS DISTINCT FROM old_location
            OR unit_change;

        IF inventory_change AND inventory_reason IS NULL THEN
            RAISE EXCEPTION 'A reason is required for every inventory change';
        END IF;
        IF inventory_change AND actual_quantity <> expected_quantity THEN
            RAISE EXCEPTION 'Stock changed since this form was loaded; reload inventory';
        END IF;
        IF old_location IS NULL AND desired_quantity > 0 AND initial_reference IS NULL THEN
            RAISE EXCEPTION 'Opening stock requires a PO or reference number';
        END IF;

        IF unit_change THEN
            IF actual_quantity <> 0 OR desired_quantity <> 0 THEN
                RAISE EXCEPTION 'Count the original position to zero before changing its unit; unit conversions cannot be inferred';
            END IF;
            new_uom := private.resolve_phase1_uom(p_product->>'unit');
            IF old_location IS NULL THEN
                UPDATE public.products SET default_uom_id = new_uom WHERE product_id = p_product_id;
            END IF;
            INSERT INTO public.product_uoms(product_id, uom_id, conversion_to_default)
            VALUES (p_product_id, new_uom, NULL)
            ON CONFLICT DO NOTHING;
        END IF;

        IF inventory_change AND NOT existing.is_active THEN
            UPDATE public.products SET is_active = true WHERE product_id = p_product_id;
        END IF;

        IF old_location IS NULL OR unit_change THEN
            IF new_location IS NOT NULL THEN
                INSERT INTO public.inventory_events (
                    product_id,
                    location_id,
                    uom_id,
                    event_type,
                    quantity_delta,
                    reference,
                    notes
                )
                VALUES (
                    p_product_id,
                    new_location,
                    new_uom,
                    'INITIAL',
                    desired_quantity,
                    initial_reference,
                    COALESCE(inventory_reason, 'Inventory position configured with no stock')
                );
            END IF;
        ELSE
            IF desired_quantity <> expected_quantity THEN
                PERFORM public.record_inventory_count(
                    p_product_id,
                    old_location,
                    old_uom,
                    desired_quantity,
                    current_date,
                    inventory_reason
                );
            END IF;

            IF new_location IS DISTINCT FROM old_location THEN
                IF desired_quantity > 0 THEN
                    PERFORM public.transfer_inventory(
                        p_product_id,
                        old_uom,
                        old_location,
                        new_location,
                        desired_quantity,
                        current_date,
                        inventory_reason
                    );
                ELSE
                    INSERT INTO public.inventory_events (
                        product_id,
                        location_id,
                        uom_id,
                        event_type,
                        quantity_delta,
                        notes
                    )
                    VALUES (
                        p_product_id,
                        new_location,
                        old_uom,
                        'INITIAL',
                        0,
                        inventory_reason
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
        reorder_level = (p_product->>'reorder_level')::NUMERIC,
        reorder_quantity = (p_product->>'reorder_quantity')::NUMERIC,
        lifecycle_status = desired_status
    WHERE product_id = product_id_value;

    RETURN jsonb_build_object(
        'product_id', product_id_value,
        'location_id', new_location,
        'uom_id', new_uom
    );
END;
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;
