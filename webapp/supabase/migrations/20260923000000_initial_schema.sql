-- =============================================================================
-- CATERING PAPER GOODS / FOH DRY INVENTORY SYSTEM
-- PostgreSQL / Supabase Production Schema
--
-- Architecture:
--
-- Supabase Auth
--      |
--      v
-- app_users ---- app_roles ---- role_permissions ---- permissions
--
-- categories
-- units_of_measure
-- products
-- product_aliases
-- product_uoms
--
-- locations (hierarchical)
--
-- inventory_events  ---> PostgreSQL trigger ---> inventory_levels
--
-- audit_log
--
-- Frontend:
-- React / Vite / Vercel
--
-- Authorization:
-- PostgreSQL Row Level Security (RLS)
--
-- IMPORTANT:
-- Run this as one migration in the Supabase SQL Editor.
-- =============================================================================


BEGIN;


-- =============================================================================
-- EXTENSIONS / PRIVATE SCHEMA
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE SCHEMA IF NOT EXISTS private;

REVOKE ALL ON SCHEMA private FROM PUBLIC;

GRANT USAGE ON SCHEMA private TO authenticated;


-- =============================================================================
-- IAM
-- =============================================================================


CREATE TABLE public.app_roles (
    role_code TEXT PRIMARY KEY,

    role_name TEXT NOT NULL UNIQUE,

    role_rank INTEGER NOT NULL,

    description TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT app_roles_code_format
        CHECK (role_code ~ '^[a-z_]+$'),

    CONSTRAINT app_roles_rank_positive
        CHECK (role_rank > 0)
);


CREATE TABLE public.permissions (
    permission_code TEXT PRIMARY KEY,

    description TEXT NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT permissions_code_format
        CHECK (permission_code ~ '^[a-z_]+\.[a-z_]+$')
);


CREATE TABLE public.role_permissions (
    role_code TEXT NOT NULL
        REFERENCES public.app_roles(role_code)
        ON DELETE CASCADE,

    permission_code TEXT NOT NULL
        REFERENCES public.permissions(permission_code)
        ON DELETE CASCADE,

    PRIMARY KEY (role_code, permission_code)
);


CREATE TABLE public.app_users (
    user_id UUID PRIMARY KEY
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    email TEXT UNIQUE,

    display_name TEXT NOT NULL,

    role_code TEXT NOT NULL DEFAULT 'guest'
        REFERENCES public.app_roles(role_code),

    is_active BOOLEAN NOT NULL DEFAULT true,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    role_updated_at TIMESTAMPTZ,

    role_updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL
);


CREATE INDEX idx_app_users_role
    ON public.app_users(role_code);

CREATE INDEX idx_app_users_active
    ON public.app_users(is_active);


-- =============================================================================
-- SEED APPLICATION ROLES
-- =============================================================================


INSERT INTO public.app_roles
(
    role_code,
    role_name,
    role_rank,
    description
)
VALUES
(
    'admin',
    'Administrator',
    100,
    'Full system access including IAM, audit history, locations and inventory.'
),
(
    'manager',
    'Manager',
    50,
    'Operational access to products and inventory without IAM administration.'
),
(
    'guest',
    'Guest',
    10,
    'Read-only access to current inventory, products and locations.'
)
ON CONFLICT (role_code)
DO UPDATE SET
    role_name = EXCLUDED.role_name,
    role_rank = EXCLUDED.role_rank,
    description = EXCLUDED.description;


-- =============================================================================
-- SEED PERMISSIONS
-- =============================================================================


INSERT INTO public.permissions
(
    permission_code,
    description
)
VALUES

-- Inventory

(
    'inventory.read',
    'View current inventory balances.'
),
(
    'inventory.history',
    'View inventory transaction and count history.'
),
(
    'inventory.count',
    'Perform physical inventory counts.'
),
(
    'inventory.receive',
    'Receive inventory into storage.'
),
(
    'inventory.issue',
    'Issue or consume inventory.'
),
(
    'inventory.adjust',
    'Perform manual inventory adjustments.'
),
(
    'inventory.transfer',
    'Transfer inventory between locations.'
),

-- Products

(
    'products.read',
    'View products and product reference information.'
),
(
    'products.write',
    'Create and modify products and product reference information.'
),
(
    'products.archive',
    'Archive or reactivate products.'
),

-- Locations

(
    'locations.read',
    'View storage locations.'
),
(
    'locations.manage',
    'Create and modify storage locations.'
),

-- IAM

(
    'iam.read',
    'View application users and assigned roles.'
),
(
    'iam.manage',
    'Change application roles and user account status.'
),

-- Audit

(
    'audit.read',
    'View application audit history.'
)

ON CONFLICT (permission_code)
DO UPDATE SET
    description = EXCLUDED.description;


-- =============================================================================
-- ROLE -> PERMISSION MAPPINGS
-- =============================================================================


-- ADMIN:
-- Receives every permission.

INSERT INTO public.role_permissions
(
    role_code,
    permission_code
)

SELECT
    'admin',
    permission_code

FROM public.permissions

ON CONFLICT DO NOTHING;


-- MANAGER:
-- Operational access.

INSERT INTO public.role_permissions
(
    role_code,
    permission_code
)
VALUES
('manager', 'inventory.read'),
('manager', 'inventory.history'),
('manager', 'inventory.count'),
('manager', 'inventory.receive'),
('manager', 'inventory.issue'),
('manager', 'inventory.adjust'),
('manager', 'inventory.transfer'),
('manager', 'products.read'),
('manager', 'products.write'),
('manager', 'locations.read')

ON CONFLICT DO NOTHING;


-- GUEST:
-- Read only.

INSERT INTO public.role_permissions
(
    role_code,
    permission_code
)
VALUES
('guest', 'inventory.read'),
('guest', 'products.read'),
('guest', 'locations.read')

ON CONFLICT DO NOTHING;


-- =============================================================================
-- PRODUCT REFERENCE TABLES
-- =============================================================================


CREATE TABLE public.categories (
    category_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    category_code TEXT NOT NULL UNIQUE,

    category_name TEXT NOT NULL UNIQUE,

    description TEXT,

    is_active BOOLEAN NOT NULL DEFAULT true,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    created_by UUID DEFAULT auth.uid()
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL
);


CREATE TABLE public.units_of_measure (
    uom_id SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    code TEXT NOT NULL UNIQUE,

    name TEXT NOT NULL UNIQUE,

    description TEXT,

    is_active BOOLEAN NOT NULL DEFAULT true,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    created_by UUID DEFAULT auth.uid()
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL
);


-- =============================================================================
-- PRODUCT MASTER
-- =============================================================================


CREATE TABLE public.products (
    product_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Human-friendly sequential identifier.
    -- React can display:
    --
    -- PG-000001
    -- PG-000002
    -- etc.

    item_no BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE,

    sku TEXT UNIQUE,

    barcode TEXT,

    product_name TEXT NOT NULL,

    brand TEXT,

    size_label TEXT,

    description TEXT,

    category_id UUID
        REFERENCES public.categories(category_id),

    default_uom_id SMALLINT NOT NULL
        REFERENCES public.units_of_measure(uom_id),

    is_active BOOLEAN NOT NULL DEFAULT true,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    created_by UUID DEFAULT auth.uid()
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL
);


CREATE INDEX idx_products_name
    ON public.products(product_name);

CREATE INDEX idx_products_category
    ON public.products(category_id);

CREATE INDEX idx_products_active
    ON public.products(is_active);


CREATE UNIQUE INDEX idx_products_identity
ON public.products
(
    lower(product_name),

    lower(
        COALESCE(brand, '')
    ),

    lower(
        COALESCE(size_label, '')
    )
);


-- =============================================================================
-- PRODUCT ALIASES
--
-- Handles inconsistent spreadsheet naming.
--
-- Example:
--
-- Orange Pekoe Tea Bags
--    |
--    +-- Tea bag, orange pekoe
--    +-- Tea bags, Orange Pekoe
--    +-- Orange Pekoe Tea
-- =============================================================================


CREATE TABLE public.product_aliases (
    alias_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    product_id UUID NOT NULL
        REFERENCES public.products(product_id)
        ON DELETE CASCADE,

    alias_name TEXT NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    created_by UUID DEFAULT auth.uid()
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL
);


CREATE UNIQUE INDEX idx_product_alias_unique_ci
    ON public.product_aliases(lower(alias_name));

CREATE INDEX idx_product_alias_product
    ON public.product_aliases(product_id);


-- =============================================================================
-- PRODUCT UNITS
--
-- A product can exist in more than one unit.
--
-- Example:
--
-- Disposable Cups
--    CASE
--    SLEEVE
--
-- conversion_to_default may remain NULL when the business does not know the
-- conversion.
-- =============================================================================


CREATE TABLE public.product_uoms (
    product_id UUID NOT NULL
        REFERENCES public.products(product_id)
        ON DELETE CASCADE,

    uom_id SMALLINT NOT NULL
        REFERENCES public.units_of_measure(uom_id),

    conversion_to_default NUMERIC(12,4),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    created_by UUID DEFAULT auth.uid()
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    PRIMARY KEY
    (
        product_id,
        uom_id
    ),

    CONSTRAINT product_uom_conversion_positive
        CHECK (
            conversion_to_default IS NULL
            OR conversion_to_default > 0
        )
);


-- =============================================================================
-- LOCATIONS
--
-- Hierarchical model:
--
-- NEZ
--   |
--   +-- Downstairs
--   |      |
--   |      +-- Green Shelf #1
--   |      +-- Green Shelf #2
--   |      +-- Silver Counter
--   |
--   +-- Upstairs
--
-- MRAC
--   |
--   +-- 5th Floor
--   +-- 6th Floor
-- =============================================================================


CREATE TABLE public.locations (
    location_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    location_code TEXT NOT NULL UNIQUE,

    location_name TEXT NOT NULL,

    location_type TEXT NOT NULL,

    parent_location_id UUID
        REFERENCES public.locations(location_id)
        ON DELETE RESTRICT,

    description TEXT,

    is_active BOOLEAN NOT NULL DEFAULT true,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    created_by UUID DEFAULT auth.uid()
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    CONSTRAINT location_type_valid
        CHECK (
            location_type IN
            (
                'building',
                'floor',
                'area',
                'room',
                'storage',
                'shelf',
                'counter',
                'other'
            )
        )
);


CREATE INDEX idx_locations_parent
    ON public.locations(parent_location_id);

CREATE INDEX idx_locations_active
    ON public.locations(is_active);


-- Prevent duplicate location names underneath the same parent.

CREATE UNIQUE INDEX idx_location_sibling_name
ON public.locations
(
    COALESCE(
        parent_location_id,
        '00000000-0000-0000-0000-000000000000'::UUID
    ),

    lower(location_name)
);


-- =============================================================================
-- CURRENT INVENTORY BALANCE
--
-- IMPORTANT:
--
-- React does NOT directly INSERT/UPDATE/DELETE this table.
--
-- PostgreSQL updates it when an inventory_event is inserted.
-- =============================================================================


CREATE TABLE public.inventory_levels (
    inventory_level_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    product_id UUID NOT NULL,

    location_id UUID NOT NULL
        REFERENCES public.locations(location_id)
        ON DELETE RESTRICT,

    uom_id SMALLINT NOT NULL,

    quantity_on_hand NUMERIC(12,3) NOT NULL DEFAULT 0,

    last_counted_at TIMESTAMPTZ,

    last_counted_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    created_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    updated_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    CONSTRAINT inventory_nonnegative
        CHECK (quantity_on_hand >= 0),

    CONSTRAINT inventory_unique_position
        UNIQUE
        (
            product_id,
            location_id,
            uom_id
        ),

    CONSTRAINT inventory_product_uom_fk
        FOREIGN KEY
        (
            product_id,
            uom_id
        )
        REFERENCES public.product_uoms
        (
            product_id,
            uom_id
        )
);


CREATE INDEX idx_inventory_product
    ON public.inventory_levels(product_id);

CREATE INDEX idx_inventory_location
    ON public.inventory_levels(location_id);

CREATE INDEX idx_inventory_product_location
    ON public.inventory_levels
    (
        product_id,
        location_id
    );


-- =============================================================================
-- IMMUTABLE INVENTORY EVENT LEDGER
--
-- Every change to inventory originates here.
--
-- EVENT TYPES:
--
-- INITIAL
-- COUNT
-- RECEIVE
-- ISSUE
-- ADJUST
-- TRANSFER_IN
-- TRANSFER_OUT
--
-- quantity_delta:
--
-- RECEIVE      positive
-- ISSUE        negative
-- ADJUST       positive or negative
-- TRANSFER_IN  positive
-- TRANSFER_OUT negative
--
-- COUNT:
--
-- Use counted_quantity.
-- PostgreSQL calculates quantity_delta automatically.
-- =============================================================================


CREATE TABLE public.inventory_events (
    event_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    event_no BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE,

    inventory_level_id UUID NOT NULL
        REFERENCES public.inventory_levels(inventory_level_id)
        ON DELETE RESTRICT,

    product_id UUID NOT NULL,

    location_id UUID NOT NULL
        REFERENCES public.locations(location_id)
        ON DELETE RESTRICT,

    uom_id SMALLINT NOT NULL,

    event_type TEXT NOT NULL,

    quantity_delta NUMERIC(12,3) NOT NULL,

    counted_quantity NUMERIC(12,3),

    quantity_before NUMERIC(12,3) NOT NULL,

    quantity_after NUMERIC(12,3) NOT NULL,

    -- Date the inventory operation applies to.
    inventory_date DATE NOT NULL DEFAULT current_date,

    -- Exact timestamp the system recorded it.
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    recorded_by UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    transfer_group_id UUID,

    reference TEXT,

    notes TEXT,

    CONSTRAINT inventory_event_type_valid
        CHECK (
            event_type IN
            (
                'INITIAL',
                'COUNT',
                'RECEIVE',
                'ISSUE',
                'ADJUST',
                'TRANSFER_IN',
                'TRANSFER_OUT'
            )
        ),

    CONSTRAINT inventory_event_after_nonnegative
        CHECK (quantity_after >= 0),

    CONSTRAINT inventory_event_count_nonnegative
        CHECK (
            counted_quantity IS NULL
            OR counted_quantity >= 0
        ),

    CONSTRAINT event_product_uom_fk
        FOREIGN KEY
        (
            product_id,
            uom_id
        )
        REFERENCES public.product_uoms
        (
            product_id,
            uom_id
        )
);


CREATE INDEX idx_events_product
    ON public.inventory_events(product_id);

CREATE INDEX idx_events_location
    ON public.inventory_events(location_id);

CREATE INDEX idx_events_inventory_date
    ON public.inventory_events(inventory_date DESC);

CREATE INDEX idx_events_recorded_at
    ON public.inventory_events(recorded_at DESC);

CREATE INDEX idx_events_product_date
    ON public.inventory_events
    (
        product_id,
        recorded_at DESC
    );

CREATE INDEX idx_events_transfer
    ON public.inventory_events(transfer_group_id)
    WHERE transfer_group_id IS NOT NULL;


-- =============================================================================
-- AUDIT LOG
-- =============================================================================


CREATE TABLE public.audit_log (
    audit_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    table_schema TEXT NOT NULL,

    table_name TEXT NOT NULL,

    operation TEXT NOT NULL,

    record_id TEXT,

    old_data JSONB,

    new_data JSONB,

    actor_id UUID
        REFERENCES auth.users(id)
        ON DELETE SET NULL,

    changed_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT audit_operation_valid
        CHECK (
            operation IN
            (
                'INSERT',
                'UPDATE',
                'DELETE'
            )
        )
);


CREATE INDEX idx_audit_changed_at
    ON public.audit_log(changed_at DESC);

CREATE INDEX idx_audit_actor
    ON public.audit_log(actor_id);

CREATE INDEX idx_audit_table
    ON public.audit_log
    (
        table_name,
        changed_at DESC
    );


-- =============================================================================
-- INITIAL REFERENCE DATA
-- =============================================================================


INSERT INTO public.categories
(
    category_code,
    category_name,
    description
)
VALUES
(
    'PAPER',
    'Paper Goods',
    'Paper-based catering and service products.'
),
(
    'DISPOSABLE',
    'Disposable Serviceware',
    'Disposable utensils, cups, plates and similar items.'
),
(
    'BEVERAGE',
    'Beverage Supplies',
    'Supplies used in beverage service.'
),
(
    'CONDIMENT',
    'Condiments',
    'Individually packaged or bulk condiment inventory.'
),
(
    'FUEL',
    'Food Service Fuel',
    'Fuel and heating products used for food service.'
),
(
    'OTHER',
    'Other',
    'Dry inventory that does not belong to another category.'
)

ON CONFLICT (category_code) DO NOTHING;


INSERT INTO public.units_of_measure
(
    code,
    name,
    description
)
VALUES
(
    'CASE',
    'Case',
    'Full case.'
),
(
    'SLEEVE',
    'Sleeve',
    'Sleeve within a case.'
),
(
    'BOX',
    'Box',
    'Box.'
),
(
    'PACK',
    'Pack',
    'Package or pack.'
),
(
    'BAG',
    'Bag',
    'Bag.'
),
(
    'ROLL',
    'Roll',
    'Roll.'
),
(
    'EACH',
    'Each',
    'Individual unit.'
)

ON CONFLICT (code) DO NOTHING;


-- =============================================================================
-- IAM HELPER
--
-- SECURITY DEFINER is deliberately placed in PRIVATE rather than PUBLIC.
-- =============================================================================


CREATE OR REPLACE FUNCTION private.has_permission(
    requested_permission TEXT
)
RETURNS BOOLEAN

LANGUAGE sql

STABLE

SECURITY DEFINER

SET search_path = ''

AS $$

    SELECT EXISTS
    (
        SELECT 1

        FROM public.app_users au

        JOIN public.role_permissions rp
          ON rp.role_code = au.role_code

        WHERE au.user_id = (SELECT auth.uid())

          AND au.is_active = true

          AND rp.permission_code = requested_permission
    );

$$;


REVOKE ALL
ON FUNCTION private.has_permission(TEXT)
FROM PUBLIC;

GRANT EXECUTE
ON FUNCTION private.has_permission(TEXT)
TO authenticated;


-- =============================================================================
-- AUTOMATIC CREATED / UPDATED METADATA
-- =============================================================================


CREATE OR REPLACE FUNCTION private.stamp_created_row()
RETURNS TRIGGER

LANGUAGE plpgsql

SET search_path = ''

AS $$

BEGIN

    NEW.created_at := now();

    IF (SELECT auth.uid()) IS NOT NULL THEN

        NEW.created_by := (SELECT auth.uid());

    END IF;

    NEW.updated_at := now();

    IF (SELECT auth.uid()) IS NOT NULL THEN

        NEW.updated_by := (SELECT auth.uid());

    END IF;

    RETURN NEW;

END;

$$;


CREATE OR REPLACE FUNCTION private.touch_updated_row()
RETURNS TRIGGER

LANGUAGE plpgsql

SET search_path = ''

AS $$

BEGIN

    NEW.updated_at := now();

    IF (SELECT auth.uid()) IS NOT NULL THEN

        NEW.updated_by := (SELECT auth.uid());

    END IF;

    RETURN NEW;

END;

$$;


-- =============================================================================
-- AUTH USER -> APP USER
--
-- Every new authenticated account automatically becomes GUEST.
-- Admin must explicitly promote the user.
-- =============================================================================


CREATE OR REPLACE FUNCTION private.handle_new_catering_user()
RETURNS TRIGGER

LANGUAGE plpgsql

SECURITY DEFINER

SET search_path = ''

AS $$

BEGIN

    INSERT INTO public.app_users
    (
        user_id,
        email,
        display_name,
        role_code,
        is_active
    )

    VALUES
    (
        NEW.id,

        NEW.email,

        COALESCE
        (
            NEW.raw_user_meta_data ->> 'full_name',
            NEW.email,
            'User ' || left(NEW.id::TEXT, 8)
        ),

        'guest',

        true
    )

    ON CONFLICT (user_id)
    DO NOTHING;

    RETURN NEW;

END;

$$;


DROP TRIGGER IF EXISTS catering_auth_user_created
ON auth.users;


CREATE TRIGGER catering_auth_user_created

AFTER INSERT
ON auth.users

FOR EACH ROW

EXECUTE FUNCTION private.handle_new_catering_user();


-- Backfill any Supabase Auth users who existed before this migration.

INSERT INTO public.app_users
(
    user_id,
    email,
    display_name,
    role_code,
    is_active
)

SELECT
    au.id,

    au.email,

    COALESCE
    (
        au.raw_user_meta_data ->> 'full_name',
        au.email,
        'User ' || left(au.id::TEXT, 8)
    ),

    'guest',

    true

FROM auth.users au

ON CONFLICT (user_id)
DO NOTHING;


-- =============================================================================
-- IAM UPDATE PROTECTION
--
-- Protect the Auth UUID/email from being altered from the application.
-- Also prevents removal of the final active administrator.
-- =============================================================================


CREATE OR REPLACE FUNCTION private.guard_app_user_update()
RETURNS TRIGGER

LANGUAGE plpgsql

SECURITY DEFINER

SET search_path = ''

AS $$

DECLARE

    remaining_admins INTEGER;

BEGIN

    -- An application request is not allowed to modify identity information.

    IF (SELECT auth.uid()) IS NOT NULL THEN

        IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN

            RAISE EXCEPTION
                'Application user_id cannot be changed';

        END IF;

        IF NEW.email IS DISTINCT FROM OLD.email THEN

            RAISE EXCEPTION
                'Application email cannot be changed here';

        END IF;

    END IF;


    -- Prevent removal of the final active admin.

    IF
        OLD.role_code = 'admin'
        AND OLD.is_active = true
        AND
        (
            NEW.role_code <> 'admin'
            OR NEW.is_active = false
        )
    THEN

        SELECT count(*)

        INTO remaining_admins

        FROM public.app_users

        WHERE role_code = 'admin'

          AND is_active = true

          AND user_id <> OLD.user_id;


        IF remaining_admins = 0 THEN

            RAISE EXCEPTION
                'The final active administrator cannot be removed or disabled';

        END IF;

    END IF;


    IF NEW.role_code IS DISTINCT FROM OLD.role_code THEN

        NEW.role_updated_at := now();

        NEW.role_updated_by := (SELECT auth.uid());

    END IF;


    NEW.updated_at := now();

    IF (SELECT auth.uid()) IS NOT NULL THEN

        NEW.updated_by := (SELECT auth.uid());

    END IF;


    RETURN NEW;

END;

$$;


CREATE TRIGGER guard_app_user_update

BEFORE UPDATE
ON public.app_users

FOR EACH ROW

EXECUTE FUNCTION private.guard_app_user_update();


-- =============================================================================
-- AUTOMATIC DEFAULT PRODUCT UNIT
--
-- When a product is created, its default UOM is automatically registered as a
-- valid unit for that product with a conversion ratio of 1.
-- =============================================================================


CREATE OR REPLACE FUNCTION private.ensure_default_product_uom()
RETURNS TRIGGER

LANGUAGE plpgsql

SECURITY DEFINER

SET search_path = ''

AS $$

BEGIN

    INSERT INTO public.product_uoms
    (
        product_id,
        uom_id,
        conversion_to_default,
        created_by,
        updated_by
    )

    VALUES
    (
        NEW.product_id,
        NEW.default_uom_id,
        1,
        (SELECT auth.uid()),
        (SELECT auth.uid())
    )

    ON CONFLICT
    (
        product_id,
        uom_id
    )

    DO NOTHING;


    RETURN NEW;

END;

$$;


CREATE TRIGGER ensure_default_product_uom

AFTER INSERT OR UPDATE OF default_uom_id
ON public.products

FOR EACH ROW

EXECUTE FUNCTION private.ensure_default_product_uom();


-- =============================================================================
-- PRODUCT ARCHIVE GUARD
--
-- Managers can modify products.
-- Only administrators may change active/archive status.
-- =============================================================================


CREATE OR REPLACE FUNCTION private.guard_product_archive()
RETURNS TRIGGER

LANGUAGE plpgsql

SET search_path = ''

AS $$

BEGIN

    IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN

        IF NOT
        (
            SELECT private.has_permission(
                'products.archive'
            )
        )
        THEN

            RAISE EXCEPTION
                'You do not have permission to archive or reactivate products';

        END IF;

    END IF;


    RETURN NEW;

END;

$$;


CREATE TRIGGER guard_product_archive

BEFORE UPDATE
ON public.products

FOR EACH ROW

EXECUTE FUNCTION private.guard_product_archive();


-- =============================================================================
-- LOCATION CYCLE PROTECTION
--
-- Prevent:
--
-- NEZ
--   -> Downstairs
--       -> NEZ
--
-- which would produce an invalid hierarchy.
-- =============================================================================


CREATE OR REPLACE FUNCTION private.prevent_location_cycle()
RETURNS TRIGGER

LANGUAGE plpgsql

SECURITY DEFINER

SET search_path = ''

AS $$

DECLARE

    cycle_exists BOOLEAN;

BEGIN

    IF NEW.parent_location_id IS NULL THEN

        RETURN NEW;

    END IF;


    IF NEW.parent_location_id = NEW.location_id THEN

        RAISE EXCEPTION
            'A location cannot be its own parent';

    END IF;


    WITH RECURSIVE ancestors AS
    (
        SELECT
            l.location_id,
            l.parent_location_id

        FROM public.locations l

        WHERE l.location_id = NEW.parent_location_id


        UNION ALL


        SELECT
            parent.location_id,
            parent.parent_location_id

        FROM public.locations parent

        JOIN ancestors a
          ON parent.location_id = a.parent_location_id
    )

    SELECT EXISTS
    (
        SELECT 1

        FROM ancestors

        WHERE location_id = NEW.location_id
    )

    INTO cycle_exists;


    IF cycle_exists THEN

        RAISE EXCEPTION
            'Location hierarchy would create a cycle';

    END IF;


    RETURN NEW;

END;

$$;


CREATE TRIGGER prevent_location_cycle

BEFORE INSERT OR UPDATE OF parent_location_id
ON public.locations

FOR EACH ROW

EXECUTE FUNCTION private.prevent_location_cycle();


-- =============================================================================
-- INVENTORY EVENT PROCESSOR
--
-- Every inventory event updates the corresponding current balance.
--
-- Clients never directly change inventory_levels.quantity_on_hand.
-- =============================================================================


CREATE OR REPLACE FUNCTION private.apply_inventory_event()
RETURNS TRIGGER

LANGUAGE plpgsql

SECURITY DEFINER

SET search_path = ''

AS $$

DECLARE

    level_id UUID;

    previous_quantity NUMERIC(12,3);

    resulting_quantity NUMERIC(12,3);

BEGIN

    -- Prevent event actor spoofing from browser clients.

    IF (SELECT auth.uid()) IS NOT NULL THEN

        NEW.recorded_by := (SELECT auth.uid());

    END IF;


    -- Product must be active.

    IF NOT EXISTS
    (
        SELECT 1

        FROM public.products p

        WHERE p.product_id = NEW.product_id
          AND p.is_active = true
    )
    THEN

        RAISE EXCEPTION
            'Product does not exist or is inactive';

    END IF;


    -- Location must be active.

    IF NOT EXISTS
    (
        SELECT 1

        FROM public.locations l

        WHERE l.location_id = NEW.location_id
          AND l.is_active = true
    )
    THEN

        RAISE EXCEPTION
            'Location does not exist or is inactive';

    END IF;


    -- Unit must be valid for the product.

    IF NOT EXISTS
    (
        SELECT 1

        FROM public.product_uoms pu

        WHERE pu.product_id = NEW.product_id
          AND pu.uom_id = NEW.uom_id
    )
    THEN

        RAISE EXCEPTION
            'Unit of measure is not configured for this product';

    END IF;


    -- Ensure balance row exists.

    INSERT INTO public.inventory_levels
    (
        product_id,
        location_id,
        uom_id,
        quantity_on_hand,
        created_by,
        updated_by
    )

    VALUES
    (
        NEW.product_id,
        NEW.location_id,
        NEW.uom_id,
        0,
        NEW.recorded_by,
        NEW.recorded_by
    )

    ON CONFLICT
    (
        product_id,
        location_id,
        uom_id
    )

    DO NOTHING;


    -- Lock balance while calculating new quantity.

    SELECT
        il.inventory_level_id,
        il.quantity_on_hand

    INTO
        level_id,
        previous_quantity

    FROM public.inventory_levels il

    WHERE il.product_id = NEW.product_id

      AND il.location_id = NEW.location_id

      AND il.uom_id = NEW.uom_id

    FOR UPDATE;


    NEW.inventory_level_id := level_id;

    NEW.quantity_before := previous_quantity;


    -- -------------------------------------------------------------------------
    -- PHYSICAL COUNT
    -- -------------------------------------------------------------------------

    IF NEW.event_type = 'COUNT' THEN

        IF NEW.counted_quantity IS NULL THEN

            RAISE EXCEPTION
                'COUNT events require counted_quantity';

        END IF;


        IF NEW.counted_quantity < 0 THEN

            RAISE EXCEPTION
                'counted_quantity cannot be negative';

        END IF;


        NEW.quantity_delta :=
            NEW.counted_quantity - previous_quantity;

        resulting_quantity :=
            NEW.counted_quantity;


    -- -------------------------------------------------------------------------
    -- INITIAL INVENTORY
    -- -------------------------------------------------------------------------

    ELSIF NEW.event_type = 'INITIAL' THEN

        IF NEW.quantity_delta IS NULL
           OR NEW.quantity_delta < 0
        THEN

            RAISE EXCEPTION
                'INITIAL quantity must be zero or positive';

        END IF;


        resulting_quantity :=
            previous_quantity + NEW.quantity_delta;


    -- -------------------------------------------------------------------------
    -- RECEIVE / TRANSFER IN
    -- -------------------------------------------------------------------------

    ELSIF NEW.event_type IN
    (
        'RECEIVE',
        'TRANSFER_IN'
    )
    THEN

        IF NEW.quantity_delta IS NULL
           OR NEW.quantity_delta <= 0
        THEN

            RAISE EXCEPTION
                '% requires a positive quantity_delta',
                NEW.event_type;

        END IF;


        NEW.counted_quantity := NULL;

        resulting_quantity :=
            previous_quantity + NEW.quantity_delta;


    -- -------------------------------------------------------------------------
    -- ISSUE / TRANSFER OUT
    -- -------------------------------------------------------------------------

    ELSIF NEW.event_type IN
    (
        'ISSUE',
        'TRANSFER_OUT'
    )
    THEN

        IF NEW.quantity_delta IS NULL
           OR NEW.quantity_delta >= 0
        THEN

            RAISE EXCEPTION
                '% requires a negative quantity_delta',
                NEW.event_type;

        END IF;


        NEW.counted_quantity := NULL;

        resulting_quantity :=
            previous_quantity + NEW.quantity_delta;


    -- -------------------------------------------------------------------------
    -- MANUAL ADJUSTMENT
    -- -------------------------------------------------------------------------

    ELSIF NEW.event_type = 'ADJUST' THEN

        IF NEW.quantity_delta IS NULL
           OR NEW.quantity_delta = 0
        THEN

            RAISE EXCEPTION
                'ADJUST requires a non-zero quantity_delta';

        END IF;


        NEW.counted_quantity := NULL;

        resulting_quantity :=
            previous_quantity + NEW.quantity_delta;


    ELSE

        RAISE EXCEPTION
            'Unsupported inventory event type';

    END IF;


    -- Inventory is not permitted to go below zero.

    IF resulting_quantity < 0 THEN

        RAISE EXCEPTION
            'Inventory operation would result in negative inventory';

    END IF;


    NEW.quantity_after := resulting_quantity;


    -- Update current inventory.

    UPDATE public.inventory_levels

    SET
        quantity_on_hand = resulting_quantity,

        last_counted_at =
            CASE

                WHEN NEW.event_type IN
                (
                    'COUNT',
                    'INITIAL'
                )

                THEN NEW.recorded_at

                ELSE last_counted_at

            END,

        last_counted_by =
            CASE

                WHEN NEW.event_type IN
                (
                    'COUNT',
                    'INITIAL'
                )

                THEN NEW.recorded_by

                ELSE last_counted_by

            END,

        updated_at = now(),

        updated_by = NEW.recorded_by

    WHERE inventory_level_id = level_id;


    RETURN NEW;

END;

$$;


CREATE TRIGGER apply_inventory_event

BEFORE INSERT
ON public.inventory_events

FOR EACH ROW

EXECUTE FUNCTION private.apply_inventory_event();


-- =============================================================================
-- INVENTORY EVENT IMMUTABILITY
-- =============================================================================


CREATE OR REPLACE FUNCTION private.prevent_immutable_change()
RETURNS TRIGGER

LANGUAGE plpgsql

SET search_path = ''

AS $$

BEGIN

    RAISE EXCEPTION
        '% records are immutable',
        TG_TABLE_NAME;

END;

$$;


CREATE TRIGGER inventory_events_immutable

BEFORE UPDATE OR DELETE
ON public.inventory_events

FOR EACH ROW

EXECUTE FUNCTION private.prevent_immutable_change();


-- =============================================================================
-- AUDIT LOG WRITER
-- =============================================================================


CREATE OR REPLACE FUNCTION private.write_audit_log()
RETURNS TRIGGER

LANGUAGE plpgsql

SECURITY DEFINER

SET search_path = ''

AS $$

DECLARE

    row_data JSONB;

    row_identifier TEXT;

BEGIN

    row_data :=
        CASE

            WHEN TG_OP = 'DELETE'
            THEN to_jsonb(OLD)

            ELSE to_jsonb(NEW)

        END;


    row_identifier :=
        COALESCE
        (
            row_data ->> 'product_id',
            row_data ->> 'inventory_level_id',
            row_data ->> 'location_id',
            row_data ->> 'user_id',
            row_data ->> 'category_id',
            row_data ->> 'alias_id',
            row_data ->> 'uom_id'
        );


    INSERT INTO public.audit_log
    (
        table_schema,
        table_name,
        operation,
        record_id,
        old_data,
        new_data,
        actor_id
    )

    VALUES
    (
        TG_TABLE_SCHEMA,

        TG_TABLE_NAME,

        TG_OP,

        row_identifier,

        CASE
            WHEN TG_OP IN ('UPDATE', 'DELETE')
            THEN to_jsonb(OLD)
            ELSE NULL
        END,

        CASE
            WHEN TG_OP IN ('INSERT', 'UPDATE')
            THEN to_jsonb(NEW)
            ELSE NULL
        END,

        (SELECT auth.uid())
    );


    IF TG_OP = 'DELETE' THEN

        RETURN OLD;

    END IF;


    RETURN NEW;

END;

$$;


-- =============================================================================
-- AUDIT TRIGGERS
-- =============================================================================


CREATE TRIGGER audit_products
AFTER INSERT OR UPDATE OR DELETE
ON public.products
FOR EACH ROW
EXECUTE FUNCTION private.write_audit_log();


CREATE TRIGGER audit_categories
AFTER INSERT OR UPDATE OR DELETE
ON public.categories
FOR EACH ROW
EXECUTE FUNCTION private.write_audit_log();


CREATE TRIGGER audit_units
AFTER INSERT OR UPDATE OR DELETE
ON public.units_of_measure
FOR EACH ROW
EXECUTE FUNCTION private.write_audit_log();


CREATE TRIGGER audit_aliases
AFTER INSERT OR UPDATE OR DELETE
ON public.product_aliases
FOR EACH ROW
EXECUTE FUNCTION private.write_audit_log();


CREATE TRIGGER audit_product_uoms
AFTER INSERT OR UPDATE OR DELETE
ON public.product_uoms
FOR EACH ROW
EXECUTE FUNCTION private.write_audit_log();


CREATE TRIGGER audit_locations
AFTER INSERT OR UPDATE OR DELETE
ON public.locations
FOR EACH ROW
EXECUTE FUNCTION private.write_audit_log();


CREATE TRIGGER audit_app_users
AFTER INSERT OR UPDATE OR DELETE
ON public.app_users
FOR EACH ROW
EXECUTE FUNCTION private.write_audit_log();


CREATE TRIGGER audit_inventory_levels
AFTER INSERT OR UPDATE OR DELETE
ON public.inventory_levels
FOR EACH ROW
EXECUTE FUNCTION private.write_audit_log();


CREATE TRIGGER audit_log_immutable
BEFORE UPDATE OR DELETE
ON public.audit_log
FOR EACH ROW
EXECUTE FUNCTION private.prevent_immutable_change();


-- =============================================================================
-- STANDARD CREATED / UPDATED TRIGGERS
-- =============================================================================


CREATE TRIGGER categories_created_stamp
BEFORE INSERT ON public.categories
FOR EACH ROW
EXECUTE FUNCTION private.stamp_created_row();

CREATE TRIGGER categories_updated_stamp
BEFORE UPDATE ON public.categories
FOR EACH ROW
EXECUTE FUNCTION private.touch_updated_row();


CREATE TRIGGER units_created_stamp
BEFORE INSERT ON public.units_of_measure
FOR EACH ROW
EXECUTE FUNCTION private.stamp_created_row();

CREATE TRIGGER units_updated_stamp
BEFORE UPDATE ON public.units_of_measure
FOR EACH ROW
EXECUTE FUNCTION private.touch_updated_row();


CREATE TRIGGER products_created_stamp
BEFORE INSERT ON public.products
FOR EACH ROW
EXECUTE FUNCTION private.stamp_created_row();

CREATE TRIGGER products_updated_stamp
BEFORE UPDATE ON public.products
FOR EACH ROW
EXECUTE FUNCTION private.touch_updated_row();


CREATE TRIGGER aliases_created_stamp
BEFORE INSERT ON public.product_aliases
FOR EACH ROW
EXECUTE FUNCTION private.stamp_created_row();

CREATE TRIGGER aliases_updated_stamp
BEFORE UPDATE ON public.product_aliases
FOR EACH ROW
EXECUTE FUNCTION private.touch_updated_row();


CREATE TRIGGER product_uoms_created_stamp
BEFORE INSERT ON public.product_uoms
FOR EACH ROW
EXECUTE FUNCTION private.stamp_created_row();

CREATE TRIGGER product_uoms_updated_stamp
BEFORE UPDATE ON public.product_uoms
FOR EACH ROW
EXECUTE FUNCTION private.touch_updated_row();


CREATE TRIGGER locations_created_stamp
BEFORE INSERT ON public.locations
FOR EACH ROW
EXECUTE FUNCTION private.stamp_created_row();

CREATE TRIGGER locations_updated_stamp
BEFORE UPDATE ON public.locations
FOR EACH ROW
EXECUTE FUNCTION private.touch_updated_row();


-- =============================================================================
-- ROW LEVEL SECURITY
-- =============================================================================


ALTER TABLE public.app_roles
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.permissions
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.role_permissions
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.app_users
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.categories
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.units_of_measure
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.products
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.product_aliases
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.product_uoms
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.locations
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.inventory_levels
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.inventory_events
ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.audit_log
ENABLE ROW LEVEL SECURITY;


-- =============================================================================
-- REVOKE DEFAULT DATA API ACCESS
-- =============================================================================


REVOKE ALL
ON TABLE
    public.app_roles,
    public.permissions,
    public.role_permissions,
    public.app_users,
    public.categories,
    public.units_of_measure,
    public.products,
    public.product_aliases,
    public.product_uoms,
    public.locations,
    public.inventory_levels,
    public.inventory_events,
    public.audit_log
FROM anon, authenticated;


-- =============================================================================
-- AUTHENTICATED USER GRANTS
-- =============================================================================


-- Reference / read access

GRANT SELECT
ON TABLE
    public.app_roles,
    public.permissions,
    public.role_permissions,
    public.app_users,
    public.categories,
    public.units_of_measure,
    public.products,
    public.product_aliases,
    public.product_uoms,
    public.locations,
    public.inventory_levels,
    public.inventory_events,
    public.audit_log
TO authenticated;


-- Product management.
-- RLS decides whether the authenticated user is actually allowed.

GRANT INSERT, UPDATE
ON TABLE
    public.categories,
    public.units_of_measure,
    public.products,
    public.product_aliases,
    public.product_uoms
TO authenticated;


-- Location management

GRANT INSERT, UPDATE
ON TABLE public.locations
TO authenticated;


-- Inventory writes only go to the immutable event ledger.

GRANT INSERT
ON TABLE public.inventory_events
TO authenticated;


-- IAM updates.
-- RLS limits this to administrators.

GRANT UPDATE
ON TABLE public.app_users
TO authenticated;


-- Identity sequences used during inserts.

GRANT USAGE, SELECT
ON SEQUENCE public.units_of_measure_uom_id_seq
TO authenticated;

GRANT USAGE, SELECT
ON SEQUENCE public.products_item_no_seq
TO authenticated;

GRANT USAGE, SELECT
ON SEQUENCE public.inventory_events_event_no_seq
TO authenticated;


-- =============================================================================
-- IAM RLS
-- =============================================================================


CREATE POLICY app_roles_read
ON public.app_roles
FOR SELECT
TO authenticated
USING (true);


CREATE POLICY permissions_read
ON public.permissions
FOR SELECT
TO authenticated
USING (true);


CREATE POLICY role_permissions_read
ON public.role_permissions
FOR SELECT
TO authenticated
USING (true);


-- Everyone may see their own application user.
-- IAM administrators may see everyone.

CREATE POLICY app_users_read
ON public.app_users
FOR SELECT
TO authenticated

USING
(
    (
        user_id = (SELECT auth.uid())
        AND is_active = true
    )

    OR

    (
        SELECT private.has_permission(
            'iam.read'
        )
    )
);


-- Only IAM administrators may update users.

CREATE POLICY app_users_update
ON public.app_users
FOR UPDATE
TO authenticated

USING
(
    (
        SELECT private.has_permission(
            'iam.manage'
        )
    )
)

WITH CHECK
(
    (
        SELECT private.has_permission(
            'iam.manage'
        )
    )
);


-- =============================================================================
-- PRODUCT / REFERENCE RLS
-- =============================================================================


CREATE POLICY categories_read
ON public.categories
FOR SELECT
TO authenticated

USING
(
    (
        SELECT private.has_permission(
            'products.read'
        )
    )
);


CREATE POLICY categories_insert
ON public.categories
FOR INSERT
TO authenticated

WITH CHECK
(
    (
        SELECT private.has_permission(
            'products.write'
        )
    )
);


CREATE POLICY categories_update
ON public.categories
FOR UPDATE
TO authenticated

USING
(
    (
        SELECT private.has_permission(
            'products.write'
        )
    )
)

WITH CHECK
(
    (
        SELECT private.has_permission(
            'products.write'
        )
    )
);


CREATE POLICY uom_read
ON public.units_of_measure
FOR SELECT
TO authenticated

USING
(
    (
        SELECT private.has_permission(
            'products.read'
        )
    )
);


CREATE POLICY uom_insert
ON public.units_of_measure
FOR INSERT
TO authenticated

WITH CHECK
(
    (
        SELECT private.has_permission(
            'products.write'
        )
    )
);


CREATE POLICY uom_update
ON public.units_of_measure
FOR UPDATE
TO authenticated

USING
(
    (
        SELECT private.has_permission(
            'products.write'
        )
    )
)

WITH CHECK
(
    (
        SELECT private.has_permission(
            'products.write'
        )
    )
);


CREATE POLICY products_read
ON public.products
FOR SELECT
TO authenticated

USING
(
    (
        SELECT private.has_permission(
            'products.read'
        )
    )
);


CREATE POLICY products_insert
ON public.products
FOR INSERT
TO authenticated

WITH CHECK
(
    (
        SELECT private.has_permission(
            'products.write'
        )
    )
);


CREATE POLICY products_update
ON public.products
FOR UPDATE
TO authenticated

USING
(
    (
        SELECT private.has_permission(
            'products.write'
        )
    )
)

WITH CHECK
(
    (
        SELECT private.has_permission(
            'products.write'
        )
    )
);


CREATE POLICY aliases_read
ON public.product_aliases
FOR SELECT
TO authenticated

USING
(
    (
        SELECT private.has_permission(
            'products.read'
        )
    )
);


CREATE POLICY aliases_insert
ON public.product_aliases
FOR INSERT
TO authenticated

WITH CHECK
(
    (
        SELECT private.has_permission(
            'products.write'
        )
    )
);


CREATE POLICY aliases_update
ON public.product_aliases
FOR UPDATE
TO authenticated

USING
(
    (
        SELECT private.has_permission(
            'products.write'
        )
    )
)

WITH CHECK
(
    (
        SELECT private.has_permission(
            'products.write'
        )
    )
);


CREATE POLICY product_uoms_read
ON public.product_uoms
FOR SELECT
TO authenticated

USING
(
    (
        SELECT private.has_permission(
            'products.read'
        )
    )
);


CREATE POLICY product_uoms_insert
ON public.product_uoms
FOR INSERT
TO authenticated

WITH CHECK
(
    (
        SELECT private.has_permission(
            'products.write'
        )
    )
);


CREATE POLICY product_uoms_update
ON public.product_uoms
FOR UPDATE
TO authenticated

USING
(
    (
        SELECT private.has_permission(
            'products.write'
        )
    )
)

WITH CHECK
(
    (
        SELECT private.has_permission(
            'products.write'
        )
    )
);


-- =============================================================================
-- LOCATION RLS
-- =============================================================================


CREATE POLICY locations_read
ON public.locations
FOR SELECT
TO authenticated

USING
(
    (
        SELECT private.has_permission(
            'locations.read'
        )
    )
);


CREATE POLICY locations_insert
ON public.locations
FOR INSERT
TO authenticated

WITH CHECK
(
    (
        SELECT private.has_permission(
            'locations.manage'
        )
    )
);


CREATE POLICY locations_update
ON public.locations
FOR UPDATE
TO authenticated

USING
(
    (
        SELECT private.has_permission(
            'locations.manage'
        )
    )
)

WITH CHECK
(
    (
        SELECT private.has_permission(
            'locations.manage'
        )
    )
);


-- =============================================================================
-- INVENTORY RLS
-- =============================================================================


CREATE POLICY inventory_levels_read
ON public.inventory_levels
FOR SELECT
TO authenticated

USING
(
    (
        SELECT private.has_permission(
            'inventory.read'
        )
    )
);


CREATE POLICY inventory_events_read
ON public.inventory_events
FOR SELECT
TO authenticated

USING
(
    (
        SELECT private.has_permission(
            'inventory.history'
        )
    )
);


-- Permission is determined by the event being inserted.

CREATE POLICY inventory_events_insert
ON public.inventory_events
FOR INSERT
TO authenticated

WITH CHECK
(
    CASE

        WHEN event_type IN
        (
            'INITIAL',
            'COUNT'
        )

        THEN
        (
            SELECT private.has_permission(
                'inventory.count'
            )
        )


        WHEN event_type = 'RECEIVE'

        THEN
        (
            SELECT private.has_permission(
                'inventory.receive'
            )
        )


        WHEN event_type = 'ISSUE'

        THEN
        (
            SELECT private.has_permission(
                'inventory.issue'
            )
        )


        WHEN event_type = 'ADJUST'

        THEN
        (
            SELECT private.has_permission(
                'inventory.adjust'
            )
        )


        WHEN event_type IN
        (
            'TRANSFER_IN',
            'TRANSFER_OUT'
        )

        THEN
        (
            SELECT private.has_permission(
                'inventory.transfer'
            )
        )


        ELSE false

    END
);


-- =============================================================================
-- AUDIT RLS
-- =============================================================================


CREATE POLICY audit_log_read
ON public.audit_log
FOR SELECT
TO authenticated

USING
(
    (
        SELECT private.has_permission(
            'audit.read'
        )
    )
);


-- =============================================================================
-- LOCATION PATH VIEW
--
-- Converts hierarchy into:
--
-- NEZ / Downstairs / Green Shelf #2
-- =============================================================================


CREATE OR REPLACE VIEW public.location_paths

WITH
(
    security_invoker = true
)

AS

WITH RECURSIVE location_tree AS
(

    SELECT
        l.location_id,
        l.location_code,
        l.location_name,
        l.location_type,
        l.parent_location_id,
        l.location_name::TEXT AS full_path,
        0 AS depth

    FROM public.locations l

    WHERE l.parent_location_id IS NULL


    UNION ALL


    SELECT
        child.location_id,
        child.location_code,
        child.location_name,
        child.location_type,
        child.parent_location_id,

        (
            parent.full_path
            || ' / '
            || child.location_name
        )::TEXT,

        parent.depth + 1

    FROM public.locations child

    JOIN location_tree parent
      ON child.parent_location_id =
         parent.location_id

)

SELECT *
FROM location_tree;


-- =============================================================================
-- CURRENT INVENTORY FRONTEND VIEW
--
-- Recommended primary read target for React.
-- =============================================================================


CREATE OR REPLACE VIEW public.inventory_current

WITH
(
    security_invoker = true
)

AS

SELECT
    il.inventory_level_id,

    p.product_id,

    p.item_no,

    (
        'PG-'
        ||
        lpad(
            p.item_no::TEXT,
            6,
            '0'
        )
    ) AS product_code,

    p.sku,

    p.product_name,

    p.brand,

    p.size_label,

    p.is_active AS product_active,

    c.category_id,

    c.category_code,

    c.category_name,

    il.location_id,

    lp.location_code,

    lp.location_name,

    lp.location_type,

    lp.full_path AS location_path,

    il.uom_id,

    u.code AS uom_code,

    u.name AS uom_name,

    il.quantity_on_hand,

    il.last_counted_at,

    il.last_counted_by,

    il.updated_at

FROM public.inventory_levels il

JOIN public.products p
  ON p.product_id = il.product_id

LEFT JOIN public.categories c
  ON c.category_id = p.category_id

JOIN public.location_paths lp
  ON lp.location_id = il.location_id

JOIN public.units_of_measure u
  ON u.uom_id = il.uom_id;


-- =============================================================================
-- CURRENT USER ACCESS VIEW
--
-- Useful after login.
--
-- React can read:
--
-- display_name
-- role_code
-- role_name
-- permissions[]
-- =============================================================================


CREATE OR REPLACE VIEW public.current_user_access

WITH
(
    security_invoker = true
)

AS

SELECT
    au.user_id,

    au.email,

    au.display_name,

    au.role_code,

    ar.role_name,

    ar.role_rank,

    au.is_active,

    COALESCE
    (
        array_agg(
            rp.permission_code
            ORDER BY rp.permission_code
        )
        FILTER
        (
            WHERE rp.permission_code IS NOT NULL
        ),

        ARRAY[]::TEXT[]
    ) AS permissions

FROM public.app_users au

JOIN public.app_roles ar
  ON ar.role_code = au.role_code

LEFT JOIN public.role_permissions rp
  ON rp.role_code = au.role_code

WHERE au.user_id = (SELECT auth.uid())

  AND au.is_active = true

GROUP BY
    au.user_id,
    au.email,
    au.display_name,
    au.role_code,
    ar.role_name,
    ar.role_rank,
    au.is_active;


GRANT SELECT
ON TABLE
    public.location_paths,
    public.inventory_current,
    public.current_user_access
TO authenticated;


REVOKE ALL
ON TABLE
    public.location_paths,
    public.inventory_current,
    public.current_user_access
FROM anon;


-- =============================================================================
-- RPC: RECORD PHYSICAL COUNT
--
-- Makes frontend count submission simpler.
--
-- PostgreSQL automatically determines:
--
-- quantity_before
-- quantity_delta
-- quantity_after
-- current balance
-- actor
-- =============================================================================


CREATE OR REPLACE FUNCTION public.record_inventory_count
(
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

    INSERT INTO public.inventory_events
    (
        product_id,
        location_id,
        uom_id,
        event_type,
        counted_quantity,
        inventory_date,
        notes
    )

    VALUES
    (
        p_product_id,
        p_location_id,
        p_uom_id,
        'COUNT',
        p_counted_quantity,
        p_inventory_date,
        p_notes
    )

    RETURNING event_id
    INTO new_event_id;


    RETURN new_event_id;

END;

$$;


REVOKE ALL
ON FUNCTION public.record_inventory_count
(
    UUID,
    UUID,
    SMALLINT,
    NUMERIC,
    DATE,
    TEXT
)
FROM PUBLIC;


GRANT EXECUTE
ON FUNCTION public.record_inventory_count
(
    UUID,
    UUID,
    SMALLINT,
    NUMERIC,
    DATE,
    TEXT
)
TO authenticated;


-- =============================================================================
-- RPC: TRANSFER INVENTORY
--
-- Generates BOTH:
--
-- TRANSFER_OUT
-- TRANSFER_IN
--
-- in the same database transaction.
-- =============================================================================


CREATE OR REPLACE FUNCTION public.transfer_inventory
(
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

    new_transfer_group UUID :=
        gen_random_uuid();

BEGIN

    IF p_quantity <= 0 THEN

        RAISE EXCEPTION
            'Transfer quantity must be greater than zero';

    END IF;


    IF p_from_location_id = p_to_location_id THEN

        RAISE EXCEPTION
            'Source and destination locations must be different';

    END IF;


    -- Remove from source.

    INSERT INTO public.inventory_events
    (
        product_id,
        location_id,
        uom_id,
        event_type,
        quantity_delta,
        inventory_date,
        transfer_group_id,
        notes
    )

    VALUES
    (
        p_product_id,
        p_from_location_id,
        p_uom_id,
        'TRANSFER_OUT',
        -p_quantity,
        p_inventory_date,
        new_transfer_group,
        p_notes
    );


    -- Add to destination.

    INSERT INTO public.inventory_events
    (
        product_id,
        location_id,
        uom_id,
        event_type,
        quantity_delta,
        inventory_date,
        transfer_group_id,
        notes
    )

    VALUES
    (
        p_product_id,
        p_to_location_id,
        p_uom_id,
        'TRANSFER_IN',
        p_quantity,
        p_inventory_date,
        new_transfer_group,
        p_notes
    );


    RETURN new_transfer_group;

END;

$$;


REVOKE ALL
ON FUNCTION public.transfer_inventory
(
    UUID,
    SMALLINT,
    UUID,
    UUID,
    NUMERIC,
    DATE,
    TEXT
)
FROM PUBLIC;


GRANT EXECUTE
ON FUNCTION public.transfer_inventory
(
    UUID,
    SMALLINT,
    UUID,
    UUID,
    NUMERIC,
    DATE,
    TEXT
)
TO authenticated;


-- =============================================================================
-- END MIGRATION
-- =============================================================================


COMMIT;


-- =============================================================================
-- FIRST ADMIN BOOTSTRAP
-- =============================================================================
--
-- IMPORTANT:
--
-- Create the user's account through Supabase Auth FIRST.
--
-- Every new account starts as GUEST.
--
-- Then run this ONCE from the Supabase SQL Editor using the real admin email:
--
--
-- UPDATE public.app_users
-- SET role_code = 'admin'
-- WHERE email = 'your-admin-email@example.com';
--
--
-- After the first admin exists, role management can be performed through
-- the React frontend because PostgreSQL RLS will authorize the administrator.
--
--
-- =============================================================================
-- THREE TEST USERS
-- =============================================================================
--
-- Example accounts for your IS project:
--
-- 1. Avery Admin
--    avery.admin@example.com
--    ADMIN
--
-- 2. Jordan Manager
--    jordan.manager@example.com
--    MANAGER
--
-- 3. Taylor Guest
--    taylor.guest@example.com
--    GUEST
--
-- Create all three in Supabase Auth first.
--
-- Then:
--
-- UPDATE public.app_users
-- SET role_code = 'admin'
-- WHERE email = 'avery.admin@example.com';
--
--
-- UPDATE public.app_users
-- SET role_code = 'manager'
-- WHERE email = 'jordan.manager@example.com';
--
--
-- Taylor does not require an UPDATE because all new accounts default to guest.
--
-- =============================================================================
