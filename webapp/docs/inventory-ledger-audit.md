# WBS 3.6 inventory ledger audit

Sygkro already uses Supabase `inventory_events` as its movement ledger. Its
database trigger updates `inventory_levels` in the same transaction. Receiving
and returns increase stock, dispatches and losses decrease stock, physical
counts set the exact quantity, and transfers write a linked pair. Existing
inventory reads, stock reporting and shortage reconciliation continue to use
the existing tables and views.

## Audit behavior

- Positive opening stock requires a user-provided PO/reference number and a
  reason. Zero opening stock records a zero-delta position creation. Without a
  location, product creation is recorded in the existing `audit_log`, with no
  inventory event.
- Inventory changes require a reason (up to 500 characters). The displayed
  virtual-signature initials are read-only and derived by the database from the
  authenticated account's display name. References are limited to 120
  characters.
- A stock receipt explicitly identified as a purchase order is displayed as
  **PO (Purchase Order)**. Other stock references remain generic. Initial
  entries, counts and transfers have their own reference types.
- CSV imports require an import reason, require a reference for positive
  opening stock, and record their source as `import`; other browser entries use
  `manual_ui`.
- New ledger rows snapshot the product name, SKU and actor display name and
  retain the authenticated user ID, database recording time, location and
  quantities. Older rows use the current catalogue as a display fallback.
  Historical names, reasons and initials are left as originally recorded.
- The forms retain a request UUID for retrying an unchanged submission. The
  database scopes it to the authenticated actor and returns the previous
  committed result for the same request. A reused key with different data is
  rejected. A new form session starts a new request.

## Database rollout

Apply the migrations in order to an isolated Supabase project, including
`20261123000000_inventory_ledger_audit.sql`,
`20261130000000_inventory_event_audit_fields.sql`,
`20261130115500_inventory_ledger_signature_reference.sql`, and finally
`20261130123000_inventory_ledger_rpc_reconciliation.sql`. The final migration
reconciles the idempotent write RPCs with the ledger audit fields, enforces
account-derived initials, and keeps browser writes behind permission-checked
RPCs. It also requires an explicit opening reference for positive initial
stock and reloads the PostgREST schema cache.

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

The sponsor decisions are profile-derived initials, a readable opening
PO/reference, required reasons for stock changes, and uniform location rules.
Additional reporting requirements can be added without editing prior ledger
events.

## Local verification

The TypeScript check, production build and all 97 Node tests pass. PostgreSQL
integration fixtures were updated for the required audit fields but were not
run in this environment because neither `psql` nor the Supabase CLI is
available. Concurrent retries, PostgREST schema registration, and signed-in
desktop and mobile browser flows still require staging verification.
