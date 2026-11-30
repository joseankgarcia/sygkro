
# Frontend setup and inventory troubleshooting

Run commands from `webapp/`. Copy `.env.example` to `.env.local` and supply the
Supabase project URL and its public publishable key (or legacy anon key). Vite
reads `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`, with
`VITE_SUPABASE_ANON_KEY` supported as a fallback. `NEXT_PUBLIC_*` names do not
configure this Vite app. Never use a service-role or secret key in the frontend.

For Vercel, set the project Root Directory to `webapp`, Build Command to
`npm run build`, and Output Directory to `dist`. Set the same `VITE_*` variables
for each deployment environment in use (Production/Preview), then redeploy:
Vite embeds these values during the build.

The login form signs in through Supabase Auth. The shared client restores and
refreshes that session, and the inventory store reloads on auth changes. Reads
target `public.inventory_current`; product name, location, quantity, and UOM come
from the view. Inventory errors appear with a Retry action instead of an empty
table. Successful reads with no visible rows have a separate empty state.

If an authenticated read succeeds but returns no rows, verify that the auth user
has an active `public.app_users` row and its assigned role has the required read
permissions in `public.role_permissions` (including `inventory.read` and the
read permissions for products, categories, locations, and units of measure).
The migration defines `inventory_current` and `location_paths` as security
invoker views, so underlying RLS policies still apply. SQL Editor results alone
do not verify access for an authenticated browser user. For a query error, use
the displayed PostgREST code/message to check grants, schema exposure, and that
the configured project contains the migration. Preserve RLS and existing roles.

Stock changes use the immutable `inventory_events` ledger. Apply migrations in
order through `20261130115500_inventory_ledger_signature_reference.sql` before
using the updated forms. New events retain the item name at entry, the
authenticated user's initials, reason and notes; opening stock also requires a
PO/reference number. Transfers and product-form inventory changes require a
reason. Older ledger events are not updated: their item names fall back to the
current catalogue, and no initials are fabricated for them. The authenticated
user ID and database-recorded timestamp remain authoritative; initials are a
readable virtual signature only.

Validation: `npm test` (inventory rendering regressions), `npm run lint`
(TypeScript), and `npm run build` (Vite + PWA). Rendering tests use fixtures;
verifying live seeded rows requires signing in to the configured Supabase project.
