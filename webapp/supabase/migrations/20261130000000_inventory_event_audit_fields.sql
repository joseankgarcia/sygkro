BEGIN;

ALTER TABLE public.inventory_events
    ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'legacy',
    ADD COLUMN IF NOT EXISTS reason_code TEXT NOT NULL DEFAULT 'other',
    ADD COLUMN IF NOT EXISTS counted_by_name TEXT,
    ADD COLUMN IF NOT EXISTS reverses_event_id UUID;

ALTER TABLE public.inventory_events
    ALTER COLUMN source SET DEFAULT 'manual_ui';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'inventory_events_source_valid'
          AND conrelid = 'public.inventory_events'::regclass
    ) THEN
        ALTER TABLE public.inventory_events
            ADD CONSTRAINT inventory_events_source_valid
            CHECK (source IN ('manual_ui', 'import', 'integration', 'system', 'legacy'));
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'inventory_events_reason_code_valid'
          AND conrelid = 'public.inventory_events'::regclass
    ) THEN
        ALTER TABLE public.inventory_events
            ADD CONSTRAINT inventory_events_reason_code_valid
            CHECK (reason_code IN (
                'physical_count', 'receiving', 'issue', 'damage', 'loss',
                'return', 'correction', 'transfer', 'initial_stock', 'other'
            ));
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'inventory_events_counted_by_length'
          AND conrelid = 'public.inventory_events'::regclass
    ) THEN
        ALTER TABLE public.inventory_events
            ADD CONSTRAINT inventory_events_counted_by_length
            CHECK (counted_by_name IS NULL OR length(btrim(counted_by_name)) BETWEEN 1 AND 200);
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'inventory_events_counted_by_only_count'
          AND conrelid = 'public.inventory_events'::regclass
    ) THEN
        ALTER TABLE public.inventory_events
            ADD CONSTRAINT inventory_events_counted_by_only_count
            CHECK (counted_by_name IS NULL OR event_type = 'COUNT');
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'inventory_events_correction_link_valid'
          AND conrelid = 'public.inventory_events'::regclass
    ) THEN
        ALTER TABLE public.inventory_events
            ADD CONSTRAINT inventory_events_correction_link_valid
            CHECK (
                (reason_code = 'correction' AND reverses_event_id IS NOT NULL AND event_type = 'COUNT')
                OR
                (reason_code <> 'correction' AND reverses_event_id IS NULL)
            );
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'inventory_events_reverses_event_fk'
          AND conrelid = 'public.inventory_events'::regclass
    ) THEN
        ALTER TABLE public.inventory_events
            ADD CONSTRAINT inventory_events_reverses_event_fk
            FOREIGN KEY (reverses_event_id)
            REFERENCES public.inventory_events(event_id)
            ON DELETE RESTRICT;
    END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS inventory_events_one_correction_per_event
    ON public.inventory_events(reverses_event_id)
    WHERE reverses_event_id IS NOT NULL;

CREATE OR REPLACE FUNCTION private.stamp_inventory_event_source()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
    v_original public.inventory_events%ROWTYPE;
BEGIN
    IF (SELECT auth.uid()) IS NOT NULL THEN
        NEW.source := 'manual_ui';
        NEW.recorded_by := (SELECT auth.uid());
    END IF;

    NEW.counted_by_name := NULLIF(btrim(NEW.counted_by_name), '');
    IF NEW.event_type = 'INITIAL' THEN
        NEW.reason_code := 'initial_stock';
    ELSIF NEW.event_type IN ('TRANSFER_IN', 'TRANSFER_OUT') THEN
        NEW.reason_code := 'transfer';
    END IF;

    IF NEW.reason_code = 'correction' THEN
        IF NEW.event_type <> 'COUNT' OR NEW.reverses_event_id IS NULL THEN
            RAISE EXCEPTION 'A correction must be a physical count linked to the original event';
        END IF;

        SELECT *
        INTO v_original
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

-- Run before apply_inventory_event so ledger-derived actor fields use the authenticated user.
CREATE TRIGGER a_inventory_events_stamp_source
BEFORE INSERT ON public.inventory_events
FOR EACH ROW
EXECUTE FUNCTION private.stamp_inventory_event_source();

CREATE OR REPLACE FUNCTION public.record_inventory_movement(
    p_product_id UUID,
    p_location_id UUID,
    p_uom_id SMALLINT,
    p_movement_type TEXT,
    p_quantity NUMERIC,
    p_reason_code TEXT,
    p_reference TEXT DEFAULT NULL,
    p_notes TEXT DEFAULT NULL,
    p_counted_by_name TEXT DEFAULT NULL,
    p_reverses_event_id UUID DEFAULT NULL,
    p_inventory_date DATE DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_event_type TEXT;
    v_event_id UUID;
    v_original public.inventory_events%ROWTYPE;
BEGIN
    IF p_quantity IS NULL OR p_quantity < 0 OR p_quantity > 999999999.999
       OR p_quantity <> round(p_quantity, 3) THEN
        RAISE EXCEPTION 'Quantity must be nonnegative with at most three decimal places';
    END IF;

    IF p_reason_code IS NULL OR NULLIF(btrim(p_notes), '') IS NULL THEN
        RAISE EXCEPTION 'A reason code and explanatory notes are required';
    END IF;

    IF p_movement_type = 'adjustment' THEN
        v_event_type := 'COUNT';
    ELSIF p_movement_type IN ('stock_in', 'return') THEN
        v_event_type := 'RECEIVE';
        IF p_quantity = 0 THEN RAISE EXCEPTION 'Movement quantity must be greater than zero'; END IF;
    ELSIF p_movement_type IN ('stock_out', 'damaged', 'lost') THEN
        v_event_type := 'ISSUE';
        IF p_quantity = 0 THEN RAISE EXCEPTION 'Movement quantity must be greater than zero'; END IF;
    ELSE
        RAISE EXCEPTION 'Unsupported manual inventory movement type';
    END IF;

    IF p_reason_code NOT IN (
        'physical_count', 'receiving', 'issue', 'damage', 'loss',
        'return', 'correction', 'other'
    ) THEN
        RAISE EXCEPTION 'Invalid reason code for a manual stock movement';
    END IF;

    IF (v_event_type = 'COUNT' AND p_reason_code NOT IN ('physical_count', 'correction', 'other'))
       OR (v_event_type = 'RECEIVE' AND p_reason_code NOT IN ('receiving', 'return', 'other'))
       OR (v_event_type = 'ISSUE' AND p_reason_code NOT IN ('issue', 'damage', 'loss', 'other')) THEN
        RAISE EXCEPTION 'Reason code does not match the movement type';
    END IF;

    IF p_reason_code = 'correction' THEN
        IF v_event_type <> 'COUNT' OR p_reverses_event_id IS NULL THEN
            RAISE EXCEPTION 'A correction must be a physical count linked to the original event';
        END IF;

        SELECT *
        INTO v_original
        FROM public.inventory_events
        WHERE event_id = p_reverses_event_id
        FOR SHARE;

        IF NOT FOUND THEN RAISE EXCEPTION 'Original ledger event not found'; END IF;
        IF v_original.product_id <> p_product_id
           OR v_original.location_id <> p_location_id
           OR v_original.uom_id <> p_uom_id THEN
            RAISE EXCEPTION 'Original event must be for the same product, location, and unit';
        END IF;
        IF v_original.transfer_group_id IS NOT NULL THEN
            RAISE EXCEPTION 'Transfer events must be corrected with a paired reverse transfer';
        END IF;
        IF EXISTS (
            SELECT 1
            FROM public.inventory_events
            WHERE reverses_event_id = p_reverses_event_id
        ) THEN
            RAISE EXCEPTION 'This ledger event already has a correction';
        END IF;
    ELSIF p_reverses_event_id IS NOT NULL THEN
        RAISE EXCEPTION 'Only correction entries can link to an earlier event';
    END IF;

    IF p_counted_by_name IS NOT NULL
       AND (v_event_type <> 'COUNT' OR length(btrim(p_counted_by_name)) > 200) THEN
        RAISE EXCEPTION 'Counted-by name is valid only for counts and must be 200 characters or fewer';
    END IF;

    INSERT INTO public.inventory_events (
        product_id,
        location_id,
        uom_id,
        event_type,
        quantity_delta,
        counted_quantity,
        inventory_date,
        reference,
        notes,
        reason_code,
        counted_by_name,
        reverses_event_id
    )
    VALUES (
        p_product_id,
        p_location_id,
        p_uom_id,
        v_event_type,
        CASE
            WHEN v_event_type = 'RECEIVE' THEN p_quantity
            WHEN v_event_type = 'ISSUE' THEN -p_quantity
            ELSE 0
        END,
        CASE WHEN v_event_type = 'COUNT' THEN p_quantity ELSE NULL END,
        COALESCE(p_inventory_date, current_date),
        NULLIF(btrim(p_reference), ''),
        NULLIF(btrim(p_notes), ''),
        p_reason_code,
        NULLIF(btrim(p_counted_by_name), ''),
        p_reverses_event_id
    )
    RETURNING event_id INTO v_event_id;

    RETURN v_event_id;
END;
$$;

REVOKE ALL ON FUNCTION public.record_inventory_movement(
    UUID, UUID, SMALLINT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, UUID, DATE
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.record_inventory_movement(
    UUID, UUID, SMALLINT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, UUID, DATE
) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
