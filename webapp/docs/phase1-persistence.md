# Phase 1 persistence, with the existing UI preserved

## Required manual migration

**Not applied automatically:** `supabase/migrations/20261109000000_phase1_persistence.sql`.
The existing `20260923000000_initial_schema.sql` must already be installed.
Do not rerun that historical migration.

The one new browser-facing RPC is:

```sql
public.save_product_with_inventory(
  p_product jsonb,
  p_product_id uuid default null,
  p_original_position jsonb default null
) returns jsonb
```

Creation sends null for the last two arguments. Editing supplies the product ID
and original location/UOM/quantity. The result contains `product_id`, `location_id`
and `uom_id`, identifying the position to read and navigate to after the commit.
The client does **not** depend on `create_product_with_inventory`.

To apply manually:

1. Back up and test in a separate Supabase project first. Verify that the selected
   project already contains the initial schema, ledger, RLS and existing RPCs.
2. In that project's Supabase Dashboard, open **SQL Editor**, then **New query**.
3. Paste the entire contents of the new migration, including BEGIN/COMMIT.
   Review it and run it **once**. It is a migration, not a repeatable seed script.
4. The migration includes `NOTIFY pgrst, 'reload schema'`. Confirm registration:

   ```sql
   select to_regprocedure('public.save_product_with_inventory(jsonb,uuid,jsonb)');
   ```

5. If the API schema cache is still stale, run the following in the same project:

   ```sql
   notify pgrst, 'reload schema';
   ```

6. Confirm the local/Vercel builds point to this same project's URL/public key,
   then test using real signed-in application accounts. SQL Editor permissions
   do not prove browser RLS works. Vite environment changes require a rebuild.

Alternatively, use the normal Supabase CLI migration workflow. Review the pending
migration list and dry run before pushing; only the new migration should be
pending. When using SQL Editor with a CLI-managed project, reconcile its migration
history through your normal process before a subsequent CLI push.

Until this migration is installed, product saves require an undeployed RPC and
location address saves require a missing column. Errors such as PGRST202/PGRST204
are surfaced with migration/schema-cache guidance. There is no memory fallback.

## Persistent behavior

- Products: every existing form field is retained and mapped. Additive columns
  store cost, selling price, supplier reference, image URL, internal notes and
  lifecycle status. Existing reorder values are stored passively, as authorized;
  no threshold-management feature, scheduler or notification integration is added.
- Creation and initial stock commit in one transaction. Initial stock uses an
  INITIAL ledger event, including zero when a location is selected. Zero-stock
  products with no selected location remain visible through catalogue reads.
- Metadata edits, count changes and location moves in the product form commit
  together. Quantity changes use the existing count RPC; nonzero location moves
  use the existing transfer RPC. Original quantity is checked when changing
  inventory, so an old form cannot silently overwrite newer stock movements.
- Archive, discontinued and reactivation statuses map consistently to is_active.
  The existing archive permission remains enforced. Delete uses soft archival.
- Locations persist name/code/address and retain their existing type/hierarchy.
  Creation uses `storage`, because the original form has no type control.
  Deactivation retains history, rejects remaining stock and active child
  locations, and does not hard-delete referenced records.
- Categories persist name/description and generate the required unique category
  code internally. Delete uses is_active=false; the existing app rejects categories
  with assigned products. No DELETE permission or cascading removal is introduced.
- Receipts/returns and issues/damage/loss use inventory_events. Physical counts
  use record_inventory_count; transfers use transfer_inventory. Event immutability
  and trigger-maintained balances are preserved.
- All successful writes refetch authoritative, paged Supabase data. A committed
  write followed by a failed read returns a distinct saved-with-warning result;
  the existing alerts report it and further writes are blocked until a reload
  succeeds. Do not repeat the mutation to recover from a read failure.
- Guest reads do not request unauthorized inventory history. All browser calls
  use the existing authenticated public client; no service-role key is introduced.

## Frontend logic and UI verification

No fields, labels, buttons, icons, wrappers, styles, classes, design tokens,
navigation sections or route patterns were added, removed or renamed.

Necessary JSX attribute changes:

- Existing `onSubmit`/`onClick`: await the database and keep forms open on failure.
- Existing `disabled` on submit controls: prevent repeated submissions in flight.
- Quantity `min`/`step`/`onChange`: permit zero physical counts and three decimal
  places, replacing integer truncation. Initial quantity accepts three decimals.
- Product selector `key`/`value`, navigation callbacks and stock callback payloads:
  retain the exact product/location/UOM identity. URLs keep the same route shape;
  their item identifier is now `product~location~uom` for positioned stock.
- Signed movement calculations use the ledger's actual delta while retaining the
  same existing markup, labels and icons.

Run `node scripts/verify-phase1-ui.mjs` before committing. It compares all changed
pages/components against HEAD's original JSX, including hierarchy, fields, labels,
icons, classes and static attributes. Only necessary handler/data/input attributes
are excluded from equality. It also checks unchanged app routing, CSS, Vite config
and Bird function source. This is static verification, not a browser screenshot
or a claim of live pixel testing.

## Remaining limitations

- A legacy product-only URL is accepted only when one position is unambiguous.
  Open the row from the inventory list when a product has multiple positions.
- The unchanged free-text unit field does not collect conversion ratios. Changing
  an occupied position's unit is rejected; count the original position to zero
  first. New zero-stock UOM positions retain the old positions and ledger history;
  no ratio between different units is invented.
- A historical position cannot be unassigned by clearing its location. Choose a
  destination instead. Moving stock into an existing destination position adds
  to that position's balance; it does not overwrite it.
- Transfers in the existing schema commit immediately. There are no persistent
  pending completion/cancellation operations. Legacy handlers return explicit
  unsupported-operation errors. Reverse transfers use the existing transfer flow.
- The supplier form value is preserved as an opaque legacy reference. Supplier
  directory CRUD and organization settings remain legacy in-memory functionality
  outside this phase. Supplier referential integrity requires its separate schema
  integration; no fake supplier table or directory data was invented here.
- CSV import remains explicitly disabled. Real-time synchronization, notifications,
  and new reorder-management functionality remain outside this phase. Bird is
  unchanged. Existing direct transfer-event permissions are unchanged; the
  frontend uses only the atomic transfer RPC for transfers.
- There is no claim of live persistence/RLS verification. The migration was
  reviewed locally, not executed against PostgreSQL during this task.

## Local validation

From `webapp`:

```text
npm run lint
npm test
node scripts/verify-phase1-ui.mjs
npm run build
```

The automated tests use in-memory mocks, not live/shared database writes. A build
may be directed to a temporary output directory to preserve tracked dist files.
Frontend TypeScript excludes Deno Edge Functions, which require their own runtime
validation; Bird source is not modified to satisfy the browser compiler.

## Manual persistence checklist (isolated Supabase project)

1. Apply the new migration and confirm API registration. Leave it unapplied in a
   separate test environment to verify the actionable missing-RPC error and no
   false success or local fallback.
2. As admin/manager create a product with every form field, then refresh. Test
   initial quantities 0, 0.001 and a decimal count. Verify product/UOM/INITIAL
   rows. Also create a zero-stock product without a location and verify it remains
   in the catalogue.
3. Create with an invalid/inactive location or a duplicate SKU. Verify the whole
   transaction rolls back, including any newly created UOM/product records.
4. Edit metadata/pricing/image/notes/supplier and existing reorder values; refresh
   and verify unchanged values. Test archive/discontinued/reactivation as admin,
   and rejection as manager without products.archive.
5. Save product-form quantity and location changes; verify count/transfer ledger
   events, both position balances and atomic rollback if any step fails. Make a
   concurrent receipt while a form is open and verify stale stock edits fail.
6. Put the same product in two locations and two UOMs. Test quick stock, detail,
   editing, transfers, dashboard/search links and origin selection. Verify every
   write uses the intended position. Check a unit change on nonzero stock fails.
7. Count zero and decimals through both stock modals. Verify COUNT stores the
   absolute quantity and derives the correct signed delta. Verify issues cannot
   make balances negative and transfers either commit both legs or neither.
8. Create/edit/deactivate locations with addresses and categories with descriptions.
   Verify failures keep forms open. Verify stock/child-location guards and category
   references; history remains intact after safe soft deletion.
9. Verify guest writes and manager archive/location writes fail via both the UI
   and direct authenticated API calls. Check account suspension and RLS remain
   enforced; SQL Editor success alone is insufficient.
10. Interrupt reads immediately after a successful write. Verify a saved warning,
    no automatic duplicate mutation, and rejection of additional writes until
    reload succeeds. Restore connectivity and refetch.
11. Configure localhost/Vercel to the same Supabase project and verify the same
    records after refetching in another session. No real-time update is claimed.

## Files in this change

Created: the Phase 1 SQL migration, inventoryPersistence service, this guide,
scripts/verify-phase1-ui.mjs, tests/persistence.test.mjs and
tests/persistence-store.test.mjs.

Modified: src/lib/store/inventoryStore.tsx, src/lib/validation/schemas.ts,
src/types/inventory.ts, tsconfig.json, tests/access.test.mjs,
tests/inventory.test.mjs; dashboard pages ProductFormPage, ProductDetailPage,
InventoryListPage, TransfersPage, LocationsPage, CategoriesPage,
DashboardOverviewPage and StockMovementsPage; components DashboardLayout,
SidebarHeaderControls and GlobalSearchModal. Frontend modifications are limited
to the handlers, state, calculations and bindings described above.

For the current ledger write RPCs, audit fields and rollout steps, see [WBS 3.6 inventory ledger audit](inventory-ledger-audit.md).
