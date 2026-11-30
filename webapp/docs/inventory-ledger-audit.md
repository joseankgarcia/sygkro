# WBS 3.6 inventory ledger audit

Sygkro already uses Supabase `inventory_events` as its movement ledger. Its
database trigger updates `inventory_levels` in the same transaction. Receiving
and returns increase stock, dispatches and losses decrease stock, physical
counts set the exact quantity, and transfers write a linked pair. Existing
inventory reads, stock reporting and shortage reconciliation continue to use
the existing tables and views.

## Audit behavior

- Product creation at an assigned location records an `INITIAL` event with an
  `INIT-<product UUID>` reference. A zero opening balance records a zero-delta
  position creation. Without a location, creation is recorded in the existing
  `audit_log`, with no inventory event.
- The inventory list, product detail and product editor require a reason and
  typed initials for manual quantity changes. Initials are also required on
  product creation. The database normalizes whitespace and enforces the limits
  of 12 characters for initials, 1,000 for reasons and 120 for references.
  Typed initials are an acknowledgement associated with the authenticated user.
- A stock receipt explicitly identified as a purchase order is displayed as
  **PO (Purchase Order)**. Other stock references remain generic. Initial
  entries, counts and transfers have their own reference types.
- New ledger rows snapshot the product name, SKU and actor display name and
  retain the authenticated user ID, database recording time, location and
  quantities. Older rows use the current catalogue as a display fallback.
  Historical names, reasons and initials are left as originally recorded.
- The forms retain a request UUID for retrying an unchanged submission. The
  database scopes it to the authenticated actor and returns the previous
  committed result for the same request. A reused key with different data is
  rejected. A new form session starts a new request.

## Database rollout

Apply `supabase/migrations/20261123000000_inventory_ledger_audit.sql` to an
isolated Supabase project with the prior migrations applied. The migration adds
ledger audit columns, reference checks, a snapshot trigger and an internal
request table. It grants authenticated users the audited product-save,
movement and transfer RPCs, checks their existing permissions inside the RPCs,
and revokes browser access to the legacy inventory write entry points. It
notifies PostgREST to reload the schema cache.

Coordinate the migration and frontend release because existing frontend
sessions use the legacy RPC signatures and direct insert path. Inventory
reporting and shortage reconciliation continue to read the existing tables.
The migration leaves historical ledger rows intact.

Verify with `npm run lint`, `npm test` and `npm run build` in `webapp`.
On the isolated database, run `supabase/tests/inventory_ledger_audit.sql` and
the existing shortage SQL fixtures. In a staging browser, verify the product
form and manual adjustment, then navigate away and reload the ledger to
check the saved details at desktop and mobile widths.

## Sponsor confirmation

Confirm typed versus profile-derived initials, the initial-reference format,
whether every location follows the same audit rules, and any additional audit
reporting requirements. The implementation uses typed initials, an INIT
reference and uniform location rules pending confirmation.

## Local verification

The TypeScript check, production build and all 85 Node tests passed. An
isolated PGlite PostgreSQL instance with a minimal Supabase Auth fixture
applied all seven migrations and passed the inventory audit, shortage
notification, shortage recovery and Bird template SQL fixtures. The SQL
tests exercise role permissions, request replay, quantity reconciliation
and historical snapshots. Concurrent clients, PostgREST schema registration,
and signed-in desktop and mobile browser flows still require staging
verification.
